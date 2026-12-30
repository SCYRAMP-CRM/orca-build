import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  KNOWLEDGE_DAILY_TOKENS,
  KNOWLEDGE_WORKER_FILE,
  KnowledgeClaudeDoor,
  type KnowledgeClaudeDoorDeps
} from './knowledge-claude-door'
import { VoiceReplyRefused } from './voice-claude-reply'

let folder = ''
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'knowledge-door-'))
})
afterEach(() => {
  rmSync(folder, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

const models = { small: 'claude-haiku-5-5', large: 'claude-sonnet-5-5' }
const askedFor = (more: Record<string, unknown> = {}) =>
  writeFileSync(
    join(folder, KNOWLEDGE_WORKER_FILE),
    JSON.stringify({
      on: true,
      script: join(folder, 'main.ts'),
      args: ['watch'],
      models,
      dailyTokens: 10_000,
      ...more
    })
  )

function setup() {
  let now = new Date(2026, 11, 29, 1, 0).getTime()
  const at = { call: false }
  const children: (EventEmitter & { input: string[]; kill: ReturnType<typeof vi.fn> })[] = []
  const spawn = vi.fn((_spec: { args?: readonly string[]; env?: NodeJS.ProcessEnv }) => {
    const input: string[] = []
    const child = Object.assign(new EventEmitter(), {
      input,
      kill: vi.fn(),
      stdin: Object.assign(new EventEmitter(), { write: (line: string) => input.push(line) })
    })
    children.push(child)
    return child
  })
  const talks = {
    start: vi.fn(async () => ({ ok: true as const, talkId: 't', subscription: 's' })),
    status: vi.fn(() => ({ state: 'active' as const })),
    ask: vi.fn(async () => ({ replyId: 'r' })),
    read: vi.fn(async () => ({ text: '', next: 0, done: true })),
    end: vi.fn(async () => {}),
    dispose: vi.fn(async () => {})
  }
  const make = () =>
    new KnowledgeClaudeDoor({
      folder: () => folder,
      talks: () => talks,
      callIsOn: () => at.call,
      now: () => now,
      spawn: spawn as unknown as KnowledgeClaudeDoorDeps['spawn']
    })
  return {
    at,
    children,
    spawn,
    talks,
    make,
    door: make(),
    later: (ms: number) => {
      now += ms
    },
    ticket: (index = 0): string => JSON.parse(children[index]!.input.join('')).ticket
  }
}
const request = { system: 'S'.repeat(300), prompt: 'P'.repeat(2_700), model: models.small }
const use = (tokensIn: number, weekPercent = 10, fiveHourPercent = 10) => ({
  tokensIn,
  tokensOut: 100,
  weekPercent,
  fiveHourPercent
})

describe("the knowledge worker's door to Claude", () => {
  it('stays shut without its file, when the file says off, and when the file is not right', async () => {
    const { door, spawn, talks } = setup()
    await door.look()
    askedFor({ on: false })
    await door.look()
    askedFor({ script: 'main.ts' })
    await door.look()
    askedFor({ models: { small: 'claude-haiku-5-5', large: 'claude-opus-5-6' } })
    await door.look()
    writeFileSync(join(folder, KNOWLEDGE_WORKER_FILE), 'not json')
    await door.look()
    expect(spawn).not.toHaveBeenCalled()
    for (const ticket of ['', 'anything']) {
      await expect(door.start(ticket)).rejects.toThrow(/Only the knowledge worker/)
      await expect(door.ask(ticket, 't', request)).rejects.toThrow(/Only the knowledge worker/)
      await expect(door.read(ticket, 't', 'r', 0)).rejects.toThrow(/Only the knowledge worker/)
      await expect(door.end(ticket, 't')).rejects.toThrow(/Only the knowledge worker/)
      await expect(door.status(ticket, 't')).rejects.toThrow(/Only the knowledge worker/)
      await expect(door.today(ticket)).rejects.toThrow(/Only the knowledge worker/)
    }
    expect(talks.start).not.toHaveBeenCalled()
    expect(talks.ask).not.toHaveBeenCalled()
  })

  it('starts one worker, whose ticket goes in by its input and is in no command line, surroundings or file', async () => {
    vi.stubEnv('CLAUDE_CODE_OAUTH_TOKEN', 'made-up-token')
    vi.stubEnv('SOME_PASSWORD', 'made-up-password')
    const { door, spawn, children, ticket, talks } = setup()
    askedFor()
    await door.look()
    await door.look()
    expect(spawn).toHaveBeenCalledTimes(1)
    const spec = spawn.mock.calls[0]![0]
    expect(spec.args).toEqual([join(folder, 'main.ts'), 'watch'])
    expect(JSON.parse(children[0]!.input.join('')).models).toEqual(models)
    expect(JSON.stringify(spec)).not.toContain(ticket())
    expect(JSON.stringify(spec)).not.toMatch(/made-up/)
    expect(await door.start(ticket())).toMatchObject({ ok: true, talkId: 't' })
    expect(await door.ask(ticket(), 't', request)).toEqual({ replyId: 'r' })
    expect(readFileSync(join(folder, 'knowledge-claude', 'use.json'), 'utf8')).toBe(
      '{"day":"2026-12-29","tokens":5000,"waitUntil":0}'
    )
    // The worker's replies run at the effort it was tried with, not at the voice's low one.
    expect(talks.ask).toHaveBeenCalledWith('t', { ...request, effort: 'medium' })
  })

  it('the ticket is worth nothing once the worker ended; the next one gets another, not at once', async () => {
    const { door, children, spawn, ticket, talks, later } = setup()
    askedFor()
    await door.look()
    const first = ticket()
    children[0]!.emit('exit', 1)
    await expect(door.start(first)).rejects.toThrow(/Only the knowledge worker/)
    expect(talks.dispose).toHaveBeenCalledTimes(1)
    await door.look()
    expect(spawn).toHaveBeenCalledTimes(1)
    later(11 * 60_000)
    await door.look()
    expect(spawn).toHaveBeenCalledTimes(2)
    expect(ticket(1)).not.toBe(first)
    await expect(door.start(first)).rejects.toThrow(/Only the knowledge worker/)
    // The first one's late second farewell changes nothing for the one that runs now.
    children[0]!.emit('exit', 1)
    expect(await door.start(ticket(1))).toMatchObject({ ok: true })
  })

  it('switching the file off ends the worker and its talk', async () => {
    const { door, children, ticket, talks } = setup()
    askedFor()
    await door.look()
    const held = ticket()
    askedFor({ on: false })
    await door.look()
    expect(children[0]!.kill).toHaveBeenCalled()
    expect(talks.dispose).toHaveBeenCalled()
    await expect(door.ask(held, 't', request)).rejects.toThrow(/Only the knowledge worker/)
  })

  it('keeps its own daily limit, over a restart too, and counts what Claude said', async () => {
    const { door, make, ticket, later, children } = setup()
    askedFor()
    await door.look()
    await door.ask(ticket(), 't', request)
    expect(await door.today(ticket())).toEqual({ used: 5_000, left: 5_000, limit: 10_000 })
    door.replyEnded(use(5_900), false)
    expect(await door.today(ticket())).toEqual({ used: 6_000, left: 4_000, limit: 10_000 })
    expect(await door.ask(ticket(), 't', request)).toMatchObject({
      refused: expect.stringMatching(/daily limit/)
    })
    const again = make()
    await again.look()
    const second = JSON.parse(children[1]!.input.join('')).ticket
    expect((await again.today(second)).used).toBe(6_000)
    later(24 * 3_600_000)
    expect((await again.today(second)).used).toBe(0)
    expect(await again.ask(second, 't', request)).toEqual({ replyId: 'r' })
  })

  it('never lets the file ask for more than the door allows', async () => {
    const { door, ticket } = setup()
    askedFor({ dailyTokens: 9_000_000 })
    await door.look()
    expect((await door.today(ticket())).limit).toBe(KNOWLEDGE_DAILY_TOKENS)
  })

  it('takes one reply at a time, waits for a voice call, and a refused reply is not counted', async () => {
    const { door, ticket, at, talks } = setup()
    askedFor()
    await door.look()
    await door.ask(ticket(), 't', request)
    expect(await door.ask(ticket(), 't', request)).toMatchObject({
      refused: 'One reply at a time.'
    })
    door.replyEnded(use(400), false)
    at.call = true
    expect(await door.ask(ticket(), 't', request)).toMatchObject({ refused: 'A voice call is on.' })
    expect(await door.start(ticket())).toMatchObject({ ok: false, code: 'wait' })
    at.call = false
    talks.ask.mockRejectedValueOnce(new VoiceReplyRefused('No talk'))
    await expect(door.ask(ticket(), 't', request)).rejects.toThrow('No talk')
    expect((await door.today(ticket())).used).toBe(500)
    expect(talks.ask).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['the week is at 70 percent', use(10, 70), false, 24],
    ['the five hours are at 70 percent', use(10, 10, 70), false, 1],
    ['the subscription had no more', undefined, true, 1]
  ])('waits when %s', async (_name, took, full, hours) => {
    const { door, ticket, later } = setup()
    askedFor({ dailyTokens: 100_000 })
    await door.look()
    await door.ask(ticket(), 't', request)
    door.replyEnded(took, full)
    later(hours * 3_600_000 - 1)
    expect(await door.ask(ticket(), 't', request)).toMatchObject({
      refused: expect.stringMatching(/getting full/)
    })
    later(1)
    expect(await door.ask(ticket(), 't', request)).toEqual({ replyId: 'r' })
  })

  it('a real program gets the ticket on its input and ends when the door closes', async () => {
    const said = join(folder, 'said.json')
    writeFileSync(
      join(folder, 'main.mjs'),
      `import { writeFileSync } from 'node:fs'
process.stdin.on('data', (data) => {
  const named = Object.keys(process.env).filter((name) => /TOKEN|PASSWORD/.test(name))
  writeFileSync(${JSON.stringify(said)}, JSON.stringify({ line: JSON.parse(data), named, args: process.argv.slice(2) }))
})
process.stdin.on('end', () => process.exit(0))`
    )
    vi.stubEnv('SOME_PASSWORD', 'made-up')
    askedFor({ script: join(folder, 'main.mjs') })
    const { talks } = setup()
    const door = new KnowledgeClaudeDoor({
      folder: () => folder,
      talks: () => talks,
      callIsOn: () => false
    })
    await door.look()
    const heard = await vi.waitFor(() => JSON.parse(readFileSync(said, 'utf8')), {
      timeout: 10_000
    })
    expect(heard).toMatchObject({ named: [], args: ['watch'], line: { models } })
    expect(await door.status(heard.line.ticket, 't')).toEqual({ state: 'active' })
    door.close()
    await expect(door.status(heard.line.ticket, 't')).rejects.toThrow(/Only the knowledge worker/)
  })
})
