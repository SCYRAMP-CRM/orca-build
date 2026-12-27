// How one Claude process takes a team subscription: which launches can, and what is added to them.
// The token goes into that process's environment only. It is never written to the launch Orca keeps,
// to settings, or to the command line.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ClaudeStreamJsonLaunch } from '../claude/claude-stream-json-connection'
import { claudeSubscriptionTestApiUrl } from './claude-subscription-endpoints'

const API_URL = 'https://api.anthropic.com'
const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN'
/** Either of these outranks the token, so the chat would not be on the subscription. */
const OUTRANKING_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'] as const
/** A launch that sets one of these sends Claude somewhere a subscription token does not belong. */
const OTHER_PROVIDER_ENV = [
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
  'ANTHROPIC_UNIX_SOCKET'
] as const
const PROXY_ENV = ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy', 'ALL_PROXY'] as const

export type ClaudeSubscriptionLaunchFacts = {
  env: Record<string, string> | undefined
  options: ClaudeStreamJsonLaunch['options']
  configuredProgram?: string
  claudeConfigDir: string
}

async function readSettingsEnv(claudeConfigDir: string): Promise<Record<string, unknown>> {
  try {
    const settings = JSON.parse(await readFile(join(claudeConfigDir, 'settings.json'), 'utf8')) as {
      env?: unknown
    }
    return typeof settings.env === 'object' && settings.env !== null
      ? (settings.env as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

function proxyValue(
  env: Record<string, string> | undefined,
  name: string,
  inherited: NodeJS.ProcessEnv
): string {
  return env?.[name] ?? inherited[name] ?? ''
}

/** Whether the person has set this chat's Claude up to reach some other service or account. */
export async function claudeLaunchCanTakeSubscription(
  launch: ClaudeSubscriptionLaunchFacts,
  inherited: NodeJS.ProcessEnv = process.env
): Promise<boolean> {
  // Their own program or settings file may do anything with the environment it is given.
  if (
    launch.configuredProgram ||
    typeof launch.options.settings === 'string' ||
    Object.hasOwn(launch.options.extraArgs ?? {}, 'settings')
  ) {
    return false
  }
  const own = await readSettingsEnv(launch.claudeConfigDir)
  const set = (name: string): string =>
    String(own[name] ?? launch.env?.[name] ?? inherited[name] ?? '').trim()
  const baseUrl = set('ANTHROPIC_BASE_URL').replace(/\/+$/, '')
  return (
    (baseUrl === '' || baseUrl === API_URL || baseUrl === claudeSubscriptionTestApiUrl()) &&
    OTHER_PROVIDER_ENV.every((name) => set(name) === '') &&
    // Pinned proxies travel on the command line, so one that carries a password stays out.
    PROXY_ENV.every((name) => !set(name).includes('@') && own[name] === undefined)
  )
}

/**
 * Settings Claude ranks above a project's own, so a checked-out repository cannot send the token to
 * another address or proxy, or hand it to a key helper.
 */
function pinnedSettings(
  launch: ClaudeStreamJsonLaunch,
  inherited: NodeJS.ProcessEnv
): Record<string, unknown> {
  const overlay = typeof launch.options.settings === 'object' ? launch.options.settings : {}
  return {
    ...overlay,
    env: {
      ...(overlay as { env?: Record<string, string> }).env,
      ANTHROPIC_BASE_URL: claudeSubscriptionTestApiUrl() ?? API_URL,
      ANTHROPIC_UNIX_SOCKET: '',
      ANTHROPIC_LOG: '',
      ...Object.fromEntries(
        PROXY_ENV.map((name) => [name, proxyValue(launch.env, name, inherited)])
      )
    },
    apiKeyHelper: ''
  }
}

export function claudeLaunchWithSubscription(
  launch: ClaudeStreamJsonLaunch,
  token: string,
  inherited: NodeJS.ProcessEnv = process.env
): ClaudeStreamJsonLaunch {
  const dropped = new Set<string>([...OUTRANKING_ENV, TOKEN_ENV])
  const env = Object.fromEntries(
    Object.entries(launch.env ?? {}).filter(
      ([name, value]) =>
        !dropped.has(name.toUpperCase()) &&
        // Headers can carry their own credential, which would be sent instead of the token.
        !(
          name.toUpperCase() === 'ANTHROPIC_CUSTOM_HEADERS' &&
          /authorization|api-key|bearer/i.test(value)
        )
    )
  )
  // A kept process outlives this server, which alone can move or stop it: this one ends with it.
  const { relayChatKey: _kept, ...rest } = launch
  return {
    ...rest,
    env: { ...env, [TOKEN_ENV]: token },
    envToDelete: [
      ...(launch.envToDelete ?? []).filter((name) => name.toUpperCase() !== TOKEN_ENV),
      ...OUTRANKING_ENV
    ],
    options: {
      ...launch.options,
      settings: pinnedSettings(launch, inherited) as ClaudeStreamJsonLaunch['options']['settings']
    }
  }
}
