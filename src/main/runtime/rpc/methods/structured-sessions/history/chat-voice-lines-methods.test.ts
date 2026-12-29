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
      lines: [{ who: 'you', text: 'hello', at: 1 }],
      clearedAt: 0
    })
  })

  it('deletes the lines for the owner, tells every device up to when, and keeps them from coming back', async () => {
    await run('chatVoiceLines.append', { sessionId: A, lines: [{ who: 'you', text: 'secret', at: 1 }] })
    const done = (await run('chatVoiceLines.delete', { sessionId: A })) as { removed: number; clearedAt: number }
    expect(done.removed).toBe(1)
    // a second own device (or a reload) reads: no lines, and the time up to which a copy of its own is to be dropped
    const again = (await run('chatVoiceLines.read', { sessionId: A })) as { lines: unknown[]; clearedAt: number }
    expect(again.lines).toEqual([])
    expect(again.clearedAt).toBe(done.clearedAt)
    // a call that is still open sends the old line once more: refused for good
    expect(
      await run('chatVoiceLines.append', { sessionId: A, lines: [{ who: 'you', text: 'secret', at: 1 }] })
    ).toEqual({ kept: 0 })
  })

  it('is for the owner only: a colleague of a shared chat is refused, as for reading', () => {
    for (const name of ['chatVoiceLines.delete', 'chatVoiceLines.read', 'chatVoiceLines.append']) {
      expect(method(name)).toMatchObject({ share: 'not-shared', permission: 'workspace' })
    }
  })

  it('refuses a chat the caller may not use, and a name that is not a chat id, when deleting', async () => {
    state.refuse = true
    await expect(run('chatVoiceLines.delete', { sessionId: A })).rejects.toThrow()
    state.refuse = false
    await expect(run('chatVoiceLines.delete', { sessionId: '../x' })).rejects.toThrow()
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
