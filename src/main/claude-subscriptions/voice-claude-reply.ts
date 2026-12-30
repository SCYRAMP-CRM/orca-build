// One locked-down Claude Haiku turn for the voice, started by Orca itself with the talk's lent token in the process environment.
// The token is never given to anything else: the voice service only receives the words that come back.
// Same lock-down as the voice service's own reply connector had: no tools, no MCP, no settings, no session kept, an empty Claude
// folder of its own (nothing of this computer's login is read).

import type { ChildProcess, SpawnOptions } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readClaudeRateLimitEventWindows } from '../claude/structured/lifecycle/claude-structured-acquisition-message'
import { CLAUDE_SUBSCRIPTION_TOKEN_ISOLATION } from '../claude/cli-capabilities/claude-cli-flag-support'

export const VOICE_CLAUDE_MODEL = 'claude-haiku-5-5'
export type VoiceClaudeEffort = 'low' | 'medium' | 'high'
/** Without a level Haiku 5.5 runs at medium and thinks for seconds before a spoken word; thinking cannot be switched off here. */
export const VOICE_CLAUDE_EFFORT: VoiceClaudeEffort = 'low'
const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN'
const TURN_TIMEOUT_MS = 45_000
const KEEP = new Set(
  'SYSTEMROOT SYSTEMDRIVE WINDIR PATH PATHEXT USERPROFILE USERNAME HOME LOCALAPPDATA APPDATA TEMP TMP COMSPEC PROGRAMFILES PROGRAMDATA HOMEDRIVE HOMEPATH'.split(
    ' '
  )
)

/** An error whose words are meant to be heard or read as they are. */
export class VoiceReplyRefused extends Error {}

export type VoiceClaudeProgram = { command: string; prefixArgs?: readonly string[] }

/** The default way to start the Claude program: through the process host, like every other program Orca starts. */
export function spawnVoiceClaude(
  command: string,
  args: string[],
  options: SpawnOptions
): ChildProcess {
  const child = spawnProcess({
    program: command,
    args,
    ...(typeof options.cwd === 'string' ? { cwd: options.cwd } : {}),
    ...(options.env ? { env: options.env } : {}),
    ...(options.stdio ? { stdio: options.stdio } : {}),
    ...(options.signal ? { signal: options.signal } : {})
  })
  if (typeof options.timeout === 'number' && options.timeout > 0) {
    const timer = setTimeout(() => child.kill(), options.timeout)
    child.once('close', () => clearTimeout(timer))
  }
  return child
}

export type VoiceClaudeReplyDeps = {
  program: () => VoiceClaudeProgram
  /** Where the process runs and keeps its own empty Claude folder. */
  workDir: string
  spawn?: (command: string, args: string[], options: SpawnOptions) => ChildProcess
  env?: NodeJS.ProcessEnv
}

/** The program a person's Claude is installed as, where the voice always looked for it. */
export function defaultVoiceClaudeProgram(): VoiceClaudeProgram {
  return {
    command: join(
      process.env.USERPROFILE ?? process.env.HOME ?? homedir(),
      '.local',
      'bin',
      process.platform === 'win32' ? 'claude.exe' : 'claude'
    )
  }
}

/** Whether a `claude --version` text names a version from the first one that keeps the token from tools and hooks. */
export function claudeVersionIsolatesToken(text: string): boolean {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(text)
  if (!found) {
    return false
  }
  const have = [found[1], found[2], found[3]].map(Number)
  const first = CLAUDE_SUBSCRIPTION_TOKEN_ISOLATION.firstVersion.split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== first[i]) {
      return (have[i] ?? 0) > (first[i] ?? 0)
    }
  }
  return true
}

function baseEnv(deps: VoiceClaudeReplyDeps): Record<string, string> {
  const source = deps.env ?? process.env
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && KEEP.has(name.toUpperCase())) {
      env[name] = value
    }
  }
  return {
    ...env,
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
    CLAUDE_CONFIG_DIR: join(deps.workDir, 'claude-config')
  }
}

/** Reads the Claude program's version once and says whether it may be handed a token. Cached by the caller. */
export async function probeVoiceClaudeIsolation(deps: VoiceClaudeReplyDeps): Promise<boolean> {
  const run = deps.spawn ?? spawnVoiceClaude
  const { command, prefixArgs = [] } = deps.program()
  try {
    await mkdir(deps.workDir, { recursive: true })
  } catch {
    return false
  }
  return new Promise((resolve) => {
    let out = ''
    try {
      const child = run(command, [...prefixArgs, '--version'], {
        env: baseEnv(deps),
        cwd: deps.workDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      })
      child.stdout?.on('data', (data) => {
        out += String(data)
      })
      child.on('error', () => resolve(false))
      child.on('close', () => resolve(claudeVersionIsolatesToken(out)))
    } catch {
      resolve(false)
    }
  })
}

/** What one reply took from the subscription, for a caller that keeps a budget. */
export type VoiceClaudeUse = {
  tokensIn: number
  tokensOut: number
  weekPercent: number | null
  fiveHourPercent: number | null
}

/** The lock-down every voice Claude starts with: no tools, no MCP, no settings, no questions, nothing kept on disk. */
export const VOICE_CLAUDE_ARGS: readonly string[] = [
  '-p',
  '--safe-mode',
  '--restricted',
  '--no-chrome',
  '--strict-mcp-config',
  '--no-session-persistence',
  '--disable-slash-commands',
  '--tools',
  '',
  '--setting-sources',
  '',
  '--permission-mode',
  'dontAsk',
  '--permission-prompts',
  'none',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  '--system-prompt-snapshot',
  'off'
]

/** The token is in this one process's environment: never a file, a log or a command line. */
export function voiceClaudeEnv(deps: VoiceClaudeReplyDeps, token: string): Record<string, string> {
  return { ...baseEnv(deps), [TOKEN_ENV]: token }
}

/** One line of what the program writes. Its shape is the program's, so every field is read with care. */
// oxlint-disable-next-line typescript/no-explicit-any
export type VoiceClaudeEvent = Record<string, any>

/** What the program itself says it started with; anything beyond the lock-down ends it. */
export function isVoiceClaudeLockedDown(init: VoiceClaudeEvent, model: string): boolean {
  return (
    init.model === model &&
    init.apiKeySource === 'none' &&
    !init.tools?.length &&
    !init.mcp_servers?.length
  )
}

/** A subscription that is full (or would go on at extra cost); null while it may be used. */
export function voiceClaudeLimit(event: VoiceClaudeEvent): { resetsAt: number | undefined } | null {
  const info = event.rate_limit_info ?? {}
  if (info.isUsingOverage === false && String(info.status ?? '').startsWith('allowed')) {
    return null
  }
  const at = typeof info.resetsAt === 'number' ? info.resetsAt : undefined
  return { resetsAt: at === undefined ? undefined : at < 1e12 ? at * 1000 : at }
}

export type VoiceReplyRequest = {
  token: string
  system: string
  /** The words to answer. A promise lets the Claude process start (and finish starting) before the words are known. */
  prompt: string | Promise<string>
  effort?: VoiceClaudeEffort
  signal?: AbortSignal
  onText: (text: string) => void
  /** The subscription's allowance is used up (`resetsAt` in ms where Claude said). */
  onLimit: (resetsAt: number | undefined) => void
  /** The voice always answers with its own model; the knowledge worker names one of its two. */
  model?: string
  timeoutMs?: number
  onUse?: (use: VoiceClaudeUse) => void
}

const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0

/** Runs one turn and resolves with the whole text. Rejects with `VoiceReplyRefused` for a plain reason. */
export async function runVoiceClaudeReply(
  request: VoiceReplyRequest,
  deps: VoiceClaudeReplyDeps
): Promise<{ text: string }> {
  const run = deps.spawn ?? spawnVoiceClaude
  const model = request.model ?? VOICE_CLAUDE_MODEL
  const { command, prefixArgs = [] } = deps.program()
  await mkdir(deps.workDir, { recursive: true })
  return new Promise((resolve, reject) => {
    let week: number | null = null
    let fiveHour: number | null = null
    const child = run(
      command,
      [
        ...prefixArgs,
        ...VOICE_CLAUDE_ARGS,
        '--model',
        model,
        '--effort',
        request.effort ?? VOICE_CLAUDE_EFFORT,
        '--system-prompt',
        request.system
      ],
      {
        env: voiceClaudeEnv(deps, request.token),
        cwd: deps.workDir,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
        timeout: request.timeoutMs ?? TURN_TIMEOUT_MS,
        ...(request.signal ? { signal: request.signal } : {})
      }
    )
    let rest = ''
    let checked = false
    let sent = ''
    let final: Record<string, unknown> | null = null
    let settled = false
    const fail = (error: Error): void => {
      if (!settled) {
        settled = true
        child.kill()
        reject(error)
      }
    }
    child.stdout?.on('data', (data) => {
      const lines = (rest + String(data)).split('\n')
      rest = lines.pop() ?? ''
      for (const line of lines) {
        if (!line.trim()) {
          continue
        }
        let event: VoiceClaudeEvent
        try {
          event = JSON.parse(line)
        } catch {
          continue
        }
        if (event.subtype === 'init') {
          if (!isVoiceClaudeLockedDown(event, model)) {
            return fail(new Error('Claude setup was not the locked-down one'))
          }
          checked = true
        } else if (event.type === 'rate_limit_event') {
          const windows = readClaudeRateLimitEventWindows(event)
          week = windows?.sevenDay?.used_percentage ?? week
          fiveHour = windows?.fiveHour?.used_percentage ?? fiveHour
          const limit = voiceClaudeLimit(event)
          if (limit) {
            request.onLimit(limit.resetsAt)
            return fail(new VoiceReplyRefused('The Claude subscription allowance is used up.'))
          }
        } else if (
          event.type === 'stream_event' &&
          event.event?.type === 'content_block_delta' &&
          event.event.delta?.type === 'text_delta' &&
          checked
        ) {
          const text = String(event.event.delta.text ?? '')
          sent += text
          request.onText(text)
        } else if (event.type === 'result') {
          final = event
          const used = event.usage ?? {}
          request.onUse?.({
            tokensIn:
              count(used.input_tokens) +
              count(used.cache_creation_input_tokens) +
              count(used.cache_read_input_tokens),
            tokensOut: count(used.output_tokens),
            weekPercent: week,
            fiveHourPercent: fiveHour
          })
        }
      }
    })
    child.on('error', (error) => fail(error))
    child.on('close', () => {
      if (settled) {
        return
      }
      settled = true
      if (final?.api_error_status === 403) {
        return reject(new VoiceReplyRefused('Claude refused the request (HTTP 403).'))
      }
      if (!checked || !final || final.is_error || final.subtype !== 'success') {
        return reject(new Error('Claude did not answer'))
      }
      if (!sent && typeof final.result === 'string' && final.result) {
        sent = final.result
        request.onText(sent)
      }
      resolve({ text: sent })
    })
    if (typeof request.prompt !== 'string') {
      // Claude's print mode goes on without any input when none has come within about 3 seconds, and then ends. A first chunk
      // (a line break, which changes nothing of the words) keeps it waiting for the rest, however long the person speaks.
      child.stdin?.write('\n')
    }
    void Promise.resolve(request.prompt).then(
      (words) => child.stdin?.end(words),
      () => fail(new Error('No words came for the prepared reply'))
    )
  })
}
