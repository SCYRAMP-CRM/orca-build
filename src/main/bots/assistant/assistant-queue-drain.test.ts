import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { forgetHeldAssistantSettings } from '../bot-assistant-settings'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))
vi.mock('../../runtime/rpc/methods/orchestration/worker/worker-start-method', () => ({
  startWorker: vi.fn()
}))
vi.mock('../../runtime/rpc/orchestration/callers/session-caller-build', () => ({
  buildSessionCaller: vi.fn()
}))
vi.mock('./assistant-context', () => ({
  activeTreeDispatchIds: () => [],
  assistantTreeContext: () => ({})
}))

import { enqueueAssistantStart, readAssistantQueue } from './assistant-book'
import { type DrainDeps, MAX_START_TRIES, drainAssistantQueueOnce } from './assistant-queue-drain'

const entry = (id: string, at: number, itemUid: string | null = null) => ({
  id,
  callerSessionId: 's',
  params: { spec: id },
  itemUid,
  item: null,
  title: id,
  at,
  tries: 0
})
const settings = (enabled: boolean, maxWorkers: number) => {
  writeFileSync(join(dir, 'assistant-chat.json'), JSON.stringify({ enabled, maxWorkers }))
  forgetHeldAssistantSettings()
}

/** A fake line: `running` workers of the tree now; each start adds one. */
function fake(running: { n: number }, overrides: Partial<DrainDeps> = {}) {
  const started: string[] = []
  const deps: DrainDeps = {
    active: () => running.n,
    itemClosed: async () => false,
    start: async (_runtime, e) => {
      started.push(e.id)
      running.n += 1
    },
    gaveUp: vi.fn(async () => {}),
    ...overrides
  }
  return { deps, started }
}
const rt = assistantFixture<Parameters<typeof drainAssistantQueueOnce>[0]>({})

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-drain-'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('the Assistant’s line', () => {
  it('10 run and 2 wait; one ends and the oldest starts', async () => {
    settings(true, 10)
    enqueueAssistantStart(entry('a', 1))
    enqueueAssistantStart(entry('b', 2))
    const running = { n: 10 }
    const { deps, started } = fake(running)
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual([])
    running.n = 9
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual(['a'])
    expect(readAssistantQueue().map((e) => e.id)).toEqual(['b'])
  })

  it('a raised limit lets waiting starts go, oldest first', async () => {
    settings(true, 2)
    for (const id of ['a', 'b', 'c']) {
      enqueueAssistantStart(entry(id, 1))
    }
    const running = { n: 2 }
    const { deps, started } = fake(running)
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual([])
    settings(true, 4)
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual(['a', 'b'])
    expect(readAssistantQueue().map((e) => e.id)).toEqual(['c'])
  })

  it('a restart with two in line loses and doubles nothing', async () => {
    settings(true, 1)
    enqueueAssistantStart(entry('a', 1))
    enqueueAssistantStart(entry('b', 2))
    // "Restart": a fresh round reads the file again, with the first one already started.
    const running = { n: 0 }
    const first = fake(running)
    await drainAssistantQueueOnce(rt, first.deps)
    expect(first.started).toEqual(['a'])
    const second = fake(running)
    await drainAssistantQueueOnce(rt, second.deps)
    expect(second.started).toEqual([])
    expect(readAssistantQueue().map((e) => e.id)).toEqual(['b'])
  })

  it('an entry whose item was closed is dropped without starting', async () => {
    settings(true, 10)
    enqueueAssistantStart(entry('a', 1, 'item-1'))
    enqueueAssistantStart(entry('b', 2))
    const { deps, started } = fake(
      { n: 0 },
      { itemClosed: async (_r, e) => e.itemUid === 'item-1' }
    )
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual(['b'])
    expect(readAssistantQueue()).toEqual([])
  })

  it('after three failed tries the entry is dropped and its owner is told', async () => {
    settings(true, 10)
    enqueueAssistantStart(entry('a', 1, 'item-1'))
    const gaveUp = vi.fn(async () => {})
    const { deps } = fake(
      { n: 0 },
      {
        start: async () => {
          throw new Error('no')
        },
        gaveUp
      }
    )
    for (let i = 1; i < MAX_START_TRIES; i += 1) {
      await drainAssistantQueueOnce(rt, deps)
      expect(readAssistantQueue()[0]?.tries).toBe(i)
    }
    await drainAssistantQueueOnce(rt, deps)
    expect(readAssistantQueue()).toEqual([])
    expect(gaveUp).toHaveBeenCalledTimes(1)
  })

  it('stands still while the switch is off', async () => {
    settings(false, 10)
    enqueueAssistantStart(entry('a', 1))
    const { deps, started } = fake({ n: 0 })
    await drainAssistantQueueOnce(rt, deps)
    expect(started).toEqual([])
    expect(readAssistantQueue()).toHaveLength(1)
  })

  it('does one start at a time even if asked twice at once', async () => {
    settings(true, 10)
    enqueueAssistantStart(entry('a', 1))
    const running = { n: 0 }
    const { deps, started } = fake(running)
    await Promise.all([drainAssistantQueueOnce(rt, deps), drainAssistantQueueOnce(rt, deps)])
    expect(started).toEqual(['a'])
  })
})
