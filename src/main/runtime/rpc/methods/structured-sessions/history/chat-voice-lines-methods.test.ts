import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ folder: '', refuse: false }))
vi.mock('../../../../../orca-profiles/profile-storage-paths', () => ({
  getProfileUserDataPath: () => state.folder
}))
vi.mock('../creation/structured-agent-session-gate', () => ({
  requireInstalledStructuredHost: async () => {
    if (state.refuse) {
      throw new Error('not this chat')
    }
    return {}
  }
}))

import { CHAT_VOICE_LINES_METHODS } from './chat-voice-lines-methods'

const A = '11111111-1111-4111-8111-111111111111'
const method = (name: string) => CHAT_VOICE_LINES_METHODS.find((entry) => entry.name === name)!
const run = (name: string, params: Record<string, unknown>) =>
  (method(name).handler as (p: unknown, c: unknown) => Promise<unknown>)(params, {})

beforeEach(async () => {
  state.folder = await mkdtemp(join(tmpdir(), 'chat-voice-lines-rpc-'))
  state.refuse = false
})
afterEach(async () => {
  await rm(state.folder, { recursive: true, force: true })
})

describe('chatVoiceLines methods', () => {
  it('adds lines for a chat the caller may use, and reads them back', async () => {
    expect(
      await run('chatVoiceLines.append', {
        sessionId: A,
        lines: [{ who: 'you', text: 'hello', at: 1 }]
      })
    ).toEqual({ kept: 1 })
    expect(await run('chatVoiceLines.read', { sessionId: A })).toEqual({
      lines: [{ who: 'you', text: 'hello', at: 1 }]
    })
  })

  it('refuses a chat the caller may not use, and a name that is not a chat id', async () => {
    state.refuse = true
    await expect(run('chatVoiceLines.read', { sessionId: A })).rejects.toThrow()
    await expect(
      run('chatVoiceLines.append', { sessionId: A, lines: [{ who: 'you', text: 'x', at: 1 }] })
    ).rejects.toThrow()
    state.refuse = false
    await expect(run('chatVoiceLines.read', { sessionId: '../x' })).rejects.toThrow()
  })

  it('takes at most 200 lines at once and nothing but lines', () => {
    const schema = method('chatVoiceLines.append').params as unknown as {
      parse: (v: unknown) => unknown
    }
    expect(() => schema.parse({ sessionId: A, lines: [] })).toThrow()
    expect(() =>
      schema.parse({ sessionId: A, lines: Array.from({ length: 201 }, () => ({})) })
    ).toThrow()
    expect(() => schema.parse({ sessionId: A, lines: [{}], extra: 1 })).toThrow()
  })
})
