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
const state: { role: string | null; turn: boolean; active: number } = {
  role: 'assistant',
  turn: false,
  active: 0
}
vi.mock('./assistant-tree', () => ({ assistantRole: () => state.role }))
vi.mock('../../runtime/rpc/methods/bots-items-write-support', () => ({
  resolveItem: async () => {
    throw new Error('no store in this test')
  }
}))
vi.mock('./assistant-instance-turn', () => ({ isAssistantTurn: () => state.turn }))
vi.mock('./assistant-context', () => ({
  assistantTreeContext: () => ({ canonical: (id: string) => id }),
  assistantInUse: () => true,
  activeTreeDispatchIds: () => Array.from({ length: state.active }, (_, i) => `d${i}`),
  pendingFree: new Set<string>()
}))
vi.mock('../../runtime/orchestration/addressing/orchestration-caller-identity', () => ({
  sessionCallerOf: (c: { sessionId?: string } | undefined) => c
}))

import { readAssistantBook, readAssistantQueue } from './assistant-book'
import { runWithAssistantGate } from './assistant-start-gate'

const rt = assistantFixture<Parameters<typeof runWithAssistantGate>[0]>({
  getOrchestrationDb: () => ({})
})
const caller = assistantFixture<Parameters<typeof runWithAssistantGate>[2]>({
  sessionId: 'assistant-chat'
})
const settings = (maxWorkers: number, holdJobs = false) => {
  writeFileSync(
    join(dir, 'assistant-chat.json'),
    JSON.stringify({ enabled: true, maxWorkers, holdJobs })
  )
  forgetHeldAssistantSettings()
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-gate-'))
  Object.assign(state, { role: 'assistant', turn: false, active: 0 })
  settings(10)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const run = (params: Record<string, unknown>, terminal = false) => {
  const start = vi.fn(async (_params: Record<string, unknown>, _permission: unknown) => ({
    dispatchId: 'dNew'
  }))
  return {
    start,
    result: runWithAssistantGate(rt, params, caller, () => terminal, start)
  }
}

describe('the progress note for a start by task or retry', () => {
  it('goes as mail to the new worker, once, and not when the spec carried it', async () => {
    const inserted: unknown[] = []
    const notified: unknown[] = []
    const runtime = {
      getOrchestrationDb: () => ({ insertMessage: (m: unknown) => inserted.push(m) }),
      notifyMessageArrived: (...a: unknown[]) => notified.push(a)
    }
    const { runWithAssistantGate: run2 } = await import('./assistant-start-gate')
    const gateRuntime = assistantFixture<Parameters<typeof runWithAssistantGate>[0]>({
      ...rt,
      ...runtime
    })
    await run2(
      gateRuntime,
      { task: 'task_1' },
      caller,
      () => false,
      async () => ({ dispatchId: 'dX' })
    )
    expect(inserted).toHaveLength(1)
    expect(inserted[0]).toMatchObject({ to: 'dispatch:dX', subject: 'How to report' })
    expect(JSON.stringify(inserted[0])).toContain('update_task_progress')
    expect(notified).toEqual([['dispatch:dX', 'status']])
    await run2(
      gateRuntime,
      { retryOf: 'dY', task: 'task_2' },
      caller,
      () => false,
      async () => ({ dispatchId: 'dZ' })
    )
    expect(inserted).toHaveLength(2)
    await run2(
      gateRuntime,
      { spec: 'with a spec' },
      caller,
      () => false,
      async () => ({ dispatchId: 'dW' })
    )
    expect(inserted).toHaveLength(2)
  })
})

describe('the start gate', () => {
  it('a tree start gets Claude, the note and Full access', async () => {
    const { start, result } = run({ spec: 'Do the thing', origin: 'bot-item:u1' })
    await result
    const [params, permission] = start.mock.calls[0]
    expect(params.agent).toBe('claude')
    expect(params.spec).toContain('Do the thing')
    expect(params.spec).toContain('update_task_progress')
    expect(params.spec).not.toContain('stopped by Orca')
    expect(permission).toEqual({ agent: 'claude', mode: 'full-access' })
  })
  it('lets the job be Codex, in Full access too', async () => {
    const { start, result } = run({ spec: 'x', agent: 'codex' })
    await result
    expect(start.mock.calls[0][0].agent).toBe('codex')
    expect(start.mock.calls[0][1]).toEqual({ agent: 'codex', mode: 'full-access' })
  })
  it('with the extra check on, asks, says so in the note and refuses Codex', async () => {
    settings(10, true)
    const held = run({ spec: 'Do the thing' })
    await held.result
    expect(held.start.mock.calls[0][0].spec).toContain('stopped by Orca')
    expect(held.start.mock.calls[0][1]).toEqual({ agent: 'claude', mode: 'ask' })
    await expect(run({ spec: 'x', agent: 'codex' }).result).rejects.toThrow(
      /run as Claude chats on this computer/
    )
  })
  it('refuses another agent, a paired computer and a terminal start in plain words, and starts nothing', async () => {
    for (const [params, terminal] of [
      [{ spec: 'x', agent: 'opencode' }, false],
      [{ spec: 'x', on: 'laptop' }, false],
      [{ spec: 'x' }, true]
    ] as const) {
      const { start, result } = run({ ...params }, terminal)
      await expect(result).rejects.toThrow(/chats on this computer/)
      expect(start).not.toHaveBeenCalled()
    }
  })
  it('over the limit goes in line and starts nothing; the answer names the place', async () => {
    settings(2)
    state.active = 2
    const { start, result } = run({ spec: 'Third job', origin: 'bot-item:u3' })
    await expect(result).rejects.toThrow(/Queued, not started: place 1/)
    expect(start).not.toHaveBeenCalled()
    // Asked again, it keeps its one place.
    await expect(run({ spec: 'Third job', origin: 'bot-item:u3' }).result).rejects.toThrow(
      /place 1/
    )
    expect(readAssistantQueue()).toHaveLength(1)
    expect(readAssistantQueue()[0]).toMatchObject({
      itemUid: 'u3',
      callerSessionId: 'assistant-chat'
    })
  })
  it('a start the line takes out gets the note and Full access and is never put in line again', async () => {
    settings(1)
    state.active = 5
    const start = vi.fn(async (_params: Record<string, unknown>, _permission: unknown) => ({
      dispatchId: 'dNew'
    }))
    await runWithAssistantGate(rt, { spec: 'From the line' }, caller, () => false, start, {
      noQueue: true
    })
    const [params, permission] = start.mock.calls[0]
    expect(params.spec).toContain('update_task_progress')
    expect(params.agent).toBe('claude')
    expect(permission).toEqual({ agent: 'claude', mode: 'full-access' })
    expect(readAssistantQueue()).toEqual([])
  })
  it('a worker’s helper is never put in line, and is Full access like its parent', async () => {
    state.role = 'worker'
    state.active = 50
    const { start, result } = run({ spec: 'helper' })
    await result
    expect(start).toHaveBeenCalledTimes(1)
    expect(start.mock.calls[0][1]).toEqual({ agent: 'claude', mode: 'full-access' })
    expect(readAssistantQueue()).toEqual([])
  })
  it('a chat outside the tree is left alone', async () => {
    state.role = null
    const { start, result } = run({ spec: 'x', agent: 'codex' })
    await result
    expect(start).toHaveBeenCalledWith({ spec: 'x', agent: 'codex' }, undefined)
  })
  it('an instance in the owner’s own turn starts as today and the worker is written down as free', async () => {
    state.role = 'instance'
    state.turn = false
    const { start, result } = run({ spec: 'x', agent: 'codex' })
    await result
    expect(start).toHaveBeenCalledWith({ spec: 'x', agent: 'codex' }, undefined)
    expect(readAssistantBook().free.map((f) => f.dispatchId)).toEqual(['dNew'])
  })
  it('an instance in the Assistant’s turn starts a job of the tree', async () => {
    state.role = 'instance'
    state.turn = true
    const { start, result } = run({ spec: 'x', agent: 'codex' })
    await result
    expect(start.mock.calls[0][1]).toEqual({ agent: 'codex', mode: 'full-access' })
    expect(readAssistantBook().free).toEqual([])
  })
})
