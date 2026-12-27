import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ClaudeStreamJsonLaunch } from '../claude/claude-stream-json-connection'
import {
  claudeLaunchCanTakeSubscription,
  claudeLaunchWithSubscription
} from './claude-subscription-launch'

const TOKEN = 'sk-ant-oat01-MADEUP_launch_0000000000000000000'

const launch: ClaudeStreamJsonLaunch = {
  pathToClaudeCodeExecutable: 'claude',
  cwd: '/work',
  options: { settings: { fastMode: true } },
  env: {
    Anthropic_Api_Key: 'own-key',
    ANTHROPIC_AUTH_TOKEN: 'own-token',
    ANTHROPIC_CUSTOM_HEADERS: 'Authorization: Bearer mine',
    CLAUDE_CODE_OAUTH_TOKEN: 'older',
    HTTPS_PROXY: 'http://proxy:8080',
    KEPT: 'yes'
  },
  envToDelete: ['CLAUDE_CODE_OAUTH_TOKEN', 'OTHER'],
  relayChatKey: 'chat'
}

let home = ''
beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'orca-subscription-'))
})
afterAll(() => rm(home, { recursive: true, force: true }))

describe('a launch on a team subscription', () => {
  it('carries the token and nothing that would outrank or redirect it', () => {
    const next = claudeLaunchWithSubscription(launch, TOKEN, {})
    expect(next.env).toEqual({
      CLAUDE_CODE_OAUTH_TOKEN: TOKEN,
      HTTPS_PROXY: 'http://proxy:8080',
      KEPT: 'yes'
    })
    expect(next.envToDelete).toEqual(['OTHER', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'])
    expect(next.relayChatKey).toBeUndefined()
    expect(next.options.settings).toMatchObject({
      fastMode: true,
      apiKeyHelper: '',
      env: {
        ANTHROPIC_BASE_URL: 'https://api.anthropic.com',
        HTTPS_PROXY: 'http://proxy:8080',
        HTTP_PROXY: '',
        ANTHROPIC_UNIX_SOCKET: ''
      }
    })
    // The token never travels in the settings, which go on the command line.
    expect(JSON.stringify(next.options)).not.toContain(TOKEN)
    expect(launch.env).not.toHaveProperty('CLAUDE_CODE_OAUTH_TOKEN', TOKEN)
  })

  const facts = { env: {}, options: {}, claudeConfigDir: '' }

  it.each([
    ['their own program', { configuredProgram: 'wrapper' }],
    ['their own settings argument', { options: { extraArgs: { settings: 'mine.json' } } }],
    ['another API address', { env: { ANTHROPIC_BASE_URL: 'https://gateway.example' } }],
    ['another provider', { env: { CLAUDE_CODE_USE_BEDROCK: '1' } }],
    ['a proxy with a password', { env: { HTTPS_PROXY: 'http://a:b@proxy:8080' } }]
  ])('is refused for %s', async (_name, over) => {
    expect(await claudeLaunchCanTakeSubscription({ ...facts, ...over }, {})).toBe(false)
  })

  it('reads the person’s own settings file too', async () => {
    const own = { ...facts, claudeConfigDir: home }
    expect(await claudeLaunchCanTakeSubscription(own, {})).toBe(true)
    await writeFile(
      join(home, 'settings.json'),
      JSON.stringify({ env: { ANTHROPIC_BASE_URL: 'https://gateway.example' } })
    )
    expect(await claudeLaunchCanTakeSubscription(own, {})).toBe(false)
  })
})
