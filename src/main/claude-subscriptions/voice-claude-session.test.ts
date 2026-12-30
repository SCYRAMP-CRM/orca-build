import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceClaudeLive } from './voice-claude-live'
import { VoiceReplyRefused } from './voice-claude-reply'
import { VoiceClaudeSession } from './voice-claude-session'

const FAKE = resolve(__dirname, 'voice-claude-session.test-fixture.mjs')
const dir = mkdtempSync(join(tmpdir(), 'voice-claude-session-'))
mkdirSync(join(dir, 'w'))
const TOKEN = `sk-ant-oat01-${'S'.repeat(40)}`
const finger = (t: string): string => createHash('sha256').update(t).digest('hex').slice(0, 10)
const started: { args: string[]; child: ReturnType<typeof spawn> }[] = []
const deps = (extra: string[] = []) => ({
  program: () => ({ command: process.execPath, prefixArgs: [FAKE, ...extra] }),
  workDir: join(dir, 'w'),
  spawn: ((command: string, args: string[], options: object) => {
    const child = spawn(command, args, options as never)
    started.push({ args, child })
    return child
  }) as never
})
const open: { close(): void }[] = []
const session = (extra: string[] = [], onLimit = vi.fn()) => {
  const it = new VoiceClaudeSession({ token: TOKEN, system: 'be short', onLimit }, deps(extra))
  open.push(it)
  return it
}
afterEach(() => {
  for (const each of open.splice(0)) {
    each.close()
  }
  started.length = 0
})
afterAll(() => {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // A test Claude may still hold the folder for a moment.
  }
})

describe('a Claude kept open for the call', () => {
  it('answers turn after turn in one program, and is told things it does not answer', async () => {
    const it = session()
    it.note('the chat so far')
    const pieces: string[] = []
    const first = await it.ask('one', (t) => pieces.push(t))
    it.note('a job ended')
    const second = await it.ask('two', () => {})
    expect(first.text).toBe(`${finger(TOKEN)} answer 1 told [] to the chat so far\n\none`)
    expect(pieces.join('')).toBe(first.text)
    expect(second.text).toContain('answer 2 told [] to a job ended\n\ntwo')
    expect(started).toHaveLength(1)
  })

  it('a note is never written on its own (the program ends it with a result of its own): it goes with the next question, one message, one result', async () => {
    const it = session()
    it.note('first note')
    it.note('second note')
    it.note('third note')
    // No wait after the notes: the question is written at once, with the notes before it.
    const first = await it.ask('one', () => {})
    expect(first.text).toBe(
      `${finger(TOKEN)} answer 1 told [] to first note\n\nsecond note\n\nthird note\n\none`
    )
    // A note while an answer is being written waits for the next question.
    const pieces: string[] = []
    const slow = it.ask('SLOWLY', (t) => pieces.push(t))
    await vi.waitFor(() => expect(pieces.length).toBeGreaterThan(1))
    it.note('a job ended')
    await it.interrupt()
    await slow
    // A question dropped before it was written keeps the notes for the next one.
    it.note('a new chat line')
    const dropped = it.ask('never written', () => {})
    await it.interrupt()
    expect(await dropped).toEqual({ text: '', dropped: true })
    const next = await it.ask('three', () => {})
    expect(next.text).toContain('answer 3 told [] to a job ended\n\na new chat line\n\nthree')
    // An empty note writes and keeps nothing.
    it.note('  ')
    expect((await it.ask('four', () => {})).text).toContain('to four')
    expect(it.usable).toBe(true)
  })

  it('an answer is the answer to its own question after an interrupt before the first word and in the middle, right after a new question', async () => {
    const it = session()
    it.note('the chat')
    const pieces: string[] = []
    const first = it.ask('SLOWLY', (t) => pieces.push(t))
    await it.interrupt() // before the first word may even have come
    await first
    expect((await it.ask('two', () => {})).text).toContain('two')
    const second = it.ask('SLOWLY', (t) => pieces.push(t))
    await vi.waitFor(() => expect(pieces.length).toBeGreaterThan(1))
    const stopped = it.interrupt() // in the middle
    const third = await it.ask('three', () => {}) // asked at once, before the stop was answered
    await stopped
    await second
    expect(third.text).toContain('to three')
    expect((await it.ask('four', () => {})).text).toContain('to four')
  })

  it('keeps the lock-down, and the token off the command line', async () => {
    const it = session()
    await it.opened
    const args = started[0]!.args
    expect(args.join(' ')).not.toContain(TOKEN)
    expect(args[args.indexOf('--tools') + 1]).toBe('')
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('')
    for (const flag of [
      '--safe-mode',
      '--restricted',
      '--strict-mcp-config',
      '--no-session-persistence'
    ]) {
      expect(args).toContain(flag)
    }
  })

  it('says no word of a program that has tools', async () => {
    const heard = vi.fn()
    await expect(session(['--fake-tools']).ask('hi', heard)).rejects.toThrow(/locked-down/)
    expect(heard).not.toHaveBeenCalled()
  })

  it('stops an answer at once and takes the next words', async () => {
    const it = session()
    const pieces: string[] = []
    const slow = it.ask('SLOWLY', (t) => pieces.push(t))
    await vi.waitFor(() => expect(pieces.length).toBeGreaterThan(1))
    await it.interrupt()
    const had = pieces.length
    await slow
    expect((await it.ask('next', () => {})).text).toContain('to next')
    expect(pieces).toHaveLength(had)
    expect(started).toHaveLength(1)
  })

  it('two questions before the program has started: only the second is written and gets its own answer, and the session lives on', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const it = new VoiceClaudeSession(
        { token: TOKEN, system: 'be short', onLimit: vi.fn(), turnMs: 300 },
        deps()
      )
      open.push(it)
      const first = it.ask('first question', () => {})
      const second = it.ask('second question', () => {})
      expect(await first).toEqual({ text: '', dropped: true })
      const answer = await second
      expect(answer.text).toContain('answer 1')
      expect(answer.text).toContain('to second question')
      // The first question never reached the program (it answered once), and nothing is left waiting to close the session.

      await vi.advanceTimersByTimeAsync(600)
      expect(it.usable).toBe(true)
      vi.useRealTimers()
      expect((await it.ask('third', () => {})).text).toContain('answer 2')
    } finally {
      vi.useRealTimers()
    }
  })

  it('an interrupt before the program has started drops the question: nothing is written, and the next question works', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const it = new VoiceClaudeSession(
        { token: TOKEN, system: 'be short', onLimit: vi.fn(), turnMs: 300 },
        deps()
      )
      open.push(it)
      const dropped = it.ask('never written', () => {})
      await it.interrupt()
      expect(await dropped).toEqual({ text: '', dropped: true })
      const next = await it.ask('next', () => {})
      expect(next.text).toContain('answer 1 told [] to next')

      await vi.advanceTimersByTimeAsync(500)
      expect(it.usable).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('tells of a full subscription and refuses in plain words', async () => {
    const limit = vi.fn()
    await expect(session(['--fake-limit'], limit).ask('hi', () => {})).rejects.toBeInstanceOf(
      VoiceReplyRefused
    )
    expect(limit).toHaveBeenCalledWith(2_000_000_000_000)
  })

  it('ends its program when the call is over', async () => {
    const it = session()
    await it.opened
    it.close()
    await vi.waitFor(() =>
      expect(started[0]!.child.exitCode ?? started[0]!.child.signalCode).not.toBeNull()
    )
    await expect(it.ask('hi', () => {})).rejects.toThrow(/closed/)
  })
})

describe('the conversation of a call', () => {
  const live = (state: { token: string | null }, extra: string[] = []) => {
    const it = new VoiceClaudeLive(
      { system: 'be short', first: 'the chat' },
      { token: () => state.token, moving: () => null, onLimit: () => {}, reply: deps(extra) }
    )
    open.push(it)
    return it
  }
  const say = async (it: VoiceClaudeLive, text: string) => {
    let heard = ''
    await it.say(text, (t) => (heard += t))
    return heard
  }

  it('goes on after a move to another subscription, knowing what was said', async () => {
    const state = { token: TOKEN as string | null }
    const it = live(state)
    await say(it, 'one')
    it.note('a job ended')
    state.token = `${TOKEN}2`
    it.tokenChanged()
    const heard = await say(it, 'two')
    expect(heard).toContain(`${finger(`${TOKEN}2`)} answer 1 told [] to the chat\n\nWhat was said`)
    expect(heard).toContain('The owner: one')
    expect(heard).toContain('a job ended')
    expect(started).toHaveLength(2)
  })

  it('a question that waits for a move and is interrupted meanwhile asks nothing and is not kept; the next one works', async () => {
    const state = { token: TOKEN as string | null }
    let movedAt: () => void = () => {}
    let moving: Promise<void> | null = null
    const it = new VoiceClaudeLive(
      { system: 'be short', first: 'the chat' },
      { token: () => state.token, moving: () => moving, onLimit: () => {}, reply: deps() }
    )
    open.push(it)
    await say(it, 'one')
    moving = new Promise<void>((resolve) => (movedAt = resolve))
    let heard = ''
    const waiting = it.say('two, which is stopped', (t) => (heard += t))
    await it.interrupt()
    moving = null
    movedAt()
    await waiting
    expect(heard).toBe('')
    const next = await say(it, 'three')
    expect(next).toContain('answer 2 told []')
    expect(next).toContain('to three')
    expect(next).not.toContain('two, which is stopped')
    expect(started).toHaveLength(1)
    // What was never asked is not part of what a new session is told (the caller sends those words again with the next message).
    state.token = `${TOKEN}2`
    it.tokenChanged()
    expect(await say(it, 'four')).not.toContain('two, which is stopped')
  })

  it('an error result, and an answer that never ends (the time limit), each leave the next question with its own answer', async () => {
    const state = { token: TOKEN as string | null }
    const it = new VoiceClaudeLive(
      { system: 'be short', first: 'the chat', turnMs: 250 },
      { token: () => state.token, moving: () => null, onLimit: () => {}, reply: deps() }
    )
    open.push(it)
    expect(await say(it, 'one')).toContain('to the chat')
    // An error result: the question is not answered, and the next one is its own.
    await expect(say(it, 'ERROR')).rejects.toThrow()
    expect(await say(it, 'two')).toMatch(/told \[\] to two$/)
    // An answer that never ends: after the time limit the session is given up, and the next question gets its own on a new one.
    await expect(say(it, 'SLOWLY')).rejects.toThrow()
    const after = await say(it, 'three')
    expect(after).toContain('three')
    expect(after).not.toContain('slow')
    expect(after).toContain('The owner: one')
  })

  it('the model changes from the next answer on, in the same program, with the conversation kept; a refused switch keeps the old one', async () => {
    const state = { token: TOKEN as string | null }
    const it = live(state)
    await say(it, 'one')
    expect(await it.setModel('claude-sonnet-5-6')).toEqual({
      model: 'claude-sonnet-5-6',
      changed: true
    })
    const next = await say(it, 'two')
    expect(next).toContain('answer 2')
    expect(next).toContain('(on claude-sonnet-5-6)')
    expect(started).toHaveLength(1)
    // A model the program does not accept: nothing changes and the old name is said back.
    expect(await it.setModel('claude-opus-5-6-refused')).toEqual({
      model: 'claude-sonnet-5-6',
      changed: false
    })
    expect(await say(it, 'three')).toContain('(on claude-sonnet-5-6)')
    // A new session after a move starts on the model chosen last.
    state.token = `${TOKEN}2`
    it.tokenChanged()
    const after = await say(it, 'four')
    expect(after).toContain('(on claude-sonnet-5-6)')
    expect(after).toContain('The owner: one')
  })

  it('opens another program when the one it had is lost, and asks again by itself', async () => {
    const it = live({ token: TOKEN })
    await say(it, 'one')
    started[0]!.child.kill()
    await vi.waitFor(() =>
      expect(started[0]!.child.signalCode ?? started[0]!.child.exitCode).not.toBeNull()
    )
    expect(await say(it, 'two')).toMatch(/answer 1 told \[\] to the chat[\s\S]*two$/)
    expect(started).toHaveLength(2)
  })

  it('gives up after one more try, and refuses without a token', async () => {
    await expect(say(live({ token: TOKEN }), 'DIE')).rejects.toThrow()
    expect(started).toHaveLength(2)
    const state = { token: TOKEN as string | null }
    const it = live(state)
    state.token = null
    await expect(say(it, 'hi')).rejects.toBeInstanceOf(VoiceReplyRefused)
  })
})
