import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { VoiceClaudeLive } from './voice-claude-live'
import { VoiceReplyRefused } from './voice-claude-reply'
import { VoiceClaudeSession } from './voice-claude-session'

const FAKE = resolve(__dirname, 'voice-claude-session.stand-in.mjs')
const dir = mkdtempSync(join(tmpdir(), 'voice-claude-session-'))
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
    expect(first.text).toBe(`${finger(TOKEN)} answer 1 told [the chat so far] to one`)
    expect(pieces.join('')).toBe(first.text)
    expect(second.text).toContain('answer 2 told [a job ended] to two')
    expect(started).toHaveLength(1)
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
    const it = new VoiceClaudeSession({ token: TOKEN, system: 'be short', onLimit: vi.fn(), turnMs: 300 }, deps())
    open.push(it)
    const first = it.ask('first question', () => {})
    const second = it.ask('second question', () => {})
    expect(await first).toEqual({ text: '', dropped: true })
    const answer = await second
    expect(answer.text).toContain('answer 1')
    expect(answer.text).toContain('to second question')
    // The first question never reached the program (it answered once), and nothing is left waiting to close the session.
    await new Promise((done) => setTimeout(done, 600))
    expect(it.usable).toBe(true)
    expect((await it.ask('third', () => {})).text).toContain('answer 2')
  })

  it('an interrupt before the program has started drops the question: nothing is written, and the next question works', async () => {
    const it = new VoiceClaudeSession({ token: TOKEN, system: 'be short', onLimit: vi.fn(), turnMs: 300 }, deps())
    open.push(it)
    const dropped = it.ask('never written', () => {})
    await it.interrupt()
    expect(await dropped).toEqual({ text: '', dropped: true })
    const next = await it.ask('next', () => {})
    expect(next.text).toContain('answer 1 told [] to next')
    await new Promise((done) => setTimeout(done, 500))
    expect(it.usable).toBe(true)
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
    expect(heard).toContain(`${finger(`${TOKEN}2`)} answer 1 told [the chat | What was said`)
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
    expect(next).toContain('answer 2 told [')
    expect(next).toContain('to three')
    expect(next).not.toContain('two, which is stopped')
    expect(started).toHaveLength(1)
    // What was never asked is not part of what a new session is told (the caller sends those words again with the next message).
    state.token = `${TOKEN}2`
    it.tokenChanged()
    expect(await say(it, 'four')).not.toContain('two, which is stopped')
  })

  it('opens another program when the one it had is lost, and asks again by itself', async () => {
    const it = live({ token: TOKEN })
    await say(it, 'one')
    started[0]!.child.kill()
    await vi.waitFor(() =>
      expect(started[0]!.child.signalCode ?? started[0]!.child.exitCode).not.toBeNull()
    )
    expect(await say(it, 'two')).toContain('to two')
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
