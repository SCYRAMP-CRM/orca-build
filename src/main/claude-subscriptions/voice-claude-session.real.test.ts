// Tried only on request (VOICE_REAL_PROGRAM=<path to claude.exe>, VOICE_FAKE_API=<path to the stand-in API module>): the real Claude program,
// a made-up token, and a loopback stand-in for the API that says which user message each answer belongs to. No real reply, no real token.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { VoiceClaudeLive } from './voice-claude-live'
import { VoiceClaudeSession } from './voice-claude-session'

const program = process.env.VOICE_REAL_PROGRAM
const fakeApi = process.env.VOICE_FAKE_API
const dir = mkdtempSync(join(tmpdir(), 'voice-real-session-'))
mkdirSync(join(dir, 'w'))
mkdirSync(join(dir, 'w2'))
afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // The program may still hold the folder for a moment.
  }
})

describe.skipIf(!program || !fakeApi)('the real program, against a stand-in API', () => {
  // This opt-in integration test launches an external CLI and waits for multiple streamed replies.
  it('one result per question, and every answer is to its own question', async () => {
    const { start } = await import(/* @vite-ignore */ `file:///${fakeApi!.replace(/\\/g, '/')}`)
    const port = 21960 + Math.floor(Math.random() * 30)
    const api = await start(port, () => {})
    const it0 = new VoiceClaudeSession(
      {
        token: `sk-ant-oat01-${'M'.repeat(40)}`,
        system: 'be short',
        onLimit: () => {},
        turnMs: 20_000
      },
      {
        program: () => ({ command: program! }),
        workDir: join(dir, 'w'),
        spawn: ((command: string, args: string[], options: { env: Record<string, string> }) =>
          spawn(command, args, {
            ...options,
            env: { ...options.env, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}` }
          } as never)) as never
      }
    )
    try {
      const ask = async (text: string): Promise<string> => (await it0.ask(text, () => {})).text
      // Notes before the first question, three notes in a row
      it0.note('NOTE-A the chat so far')
      it0.note('NOTE-B a job ended')
      it0.note('NOTE-C a new chat line')
      expect(await ask('QUESTION-ONE')).toContain('QUESTION-ONE')
      // A note during an answer
      const pieces: string[] = []
      const slow = it0.ask('SLOWLY QUESTION-TWO', (t) => pieces.push(t))
      await vi.waitFor(() => expect(pieces.length).toBeGreaterThanOrEqual(2), { timeout: 30000 })
      it0.note('NOTE-D during an answer')
      // An interrupt in the middle, and a new question at once
      const stopped = it0.interrupt()
      const three = await ask('QUESTION-THREE')
      await stopped
      await slow
      expect(three).toContain('QUESTION-THREE')
      expect(three).toContain('NOTE-D')
      // An interrupt before the first word, and a new question at once
      const early = it0.ask('SLOWLY QUESTION-FOUR', () => {})
      await it0.interrupt()
      await early
      expect(await ask('QUESTION-FIVE')).toContain('QUESTION-FIVE')
      expect(await ask('QUESTION-SIX')).toContain('QUESTION-SIX')
      expect(it0.usable).toBe(true)
    } finally {
      it0.close()
      api.close()
    }
  }, 60_000)

  const realDeps = (port: number) => ({
    program: () => ({ command: program! }),
    workDir: join(dir, 'w2'),
    spawn: ((command: string, args: string[], options: { env: Record<string, string> }) =>
      spawn(command, args, {
        ...options,
        env: { ...options.env, ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}` }
      } as never)) as never
  })

  // This opt-in integration test launches an external CLI and waits for multiple streamed replies.
  it('a first question interrupted before it is written still leaves the chat for the next request to the API', async () => {
    const { start } = await import(/* @vite-ignore */ `file:///${fakeApi!.replace(/\\/g, '/')}`)
    const port = 21990 + Math.floor(Math.random() * 8)
    const api = await start(port, () => {})
    const session = new VoiceClaudeSession(
      {
        token: `sk-ant-oat01-${'N'.repeat(40)}`,
        system: 'be short',
        onLimit: () => {},
        turnMs: 20_000
      },
      realDeps(port)
    )
    try {
      session.note('CHATTEXT the whole chat')
      const first = session.ask('SLOWLY QUESTION-ONE', () => {})
      await session.interrupt() // before the first word, before it was even written
      await first
      const second = (await session.ask('QUESTION-TWO', () => {})).text
      expect(second).toContain('[chat yes')
      expect(second).toContain('QUESTION-TWO')
    } finally {
      session.close()
      api.close()
    }
  }, 60_000)

  // This opt-in integration test launches an external CLI and waits for multiple streamed replies.
  it('the token changes in the middle of the call: the first request of the new session has the chat and the turns so far', async () => {
    const { start } = await import(/* @vite-ignore */ `file:///${fakeApi!.replace(/\\/g, '/')}`)
    const port = 21998 + Math.floor(Math.random() * 8)
    const api = await start(port, () => {})
    const state = { token: `sk-ant-oat01-${'P'.repeat(40)}` as string | null }
    const live = new VoiceClaudeLive(
      { system: 'be short', first: 'CHATTEXT the whole chat' },
      { token: () => state.token, moving: () => null, onLimit: () => {}, reply: realDeps(port) }
    )
    try {
      const say = async (text: string): Promise<string> => {
        let heard = ''
        await live.say(text, (t) => (heard += t))
        return heard
      }
      expect(await say('TURNONE a question')).toContain('[chat yes')
      state.token = `sk-ant-oat01-${'Q'.repeat(40)}`
      live.tokenChanged()
      const after = await say('QUESTION-AFTER')
      expect(after).toContain('[chat yes turn1 yes]')
      expect(after).toContain('QUESTION-AFTER')
    } finally {
      live.close()
      api.close()
    }
  }, 60_000)
})
