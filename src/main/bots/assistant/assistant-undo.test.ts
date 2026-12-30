import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))
vi.mock('../../runtime/rpc/methods/orchestration/worker/worker-stop', () => ({
  stopWorkerAndHelpers: vi.fn()
}))

import type { BotItem } from '../../../shared/bots/bot-items'
import {
  enqueueAssistantStart,
  readAssistantBook,
  readAssistantQueue,
  updateAssistantBook
} from './assistant-book'
import { undoItem } from './assistant-undo'

const link = (ref: string, state: string) => ({ kind: 'dispatch', ref, latest: null, state })
const item = (links: unknown[] = [], chat = 'assistant-chat'): BotItem =>
  assistantFixture<BotItem>({ uid: 'u1', number: 12, chat: { id: chat }, links })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-undo-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const waiting = () =>
  enqueueAssistantStart({
    id: 'q1',
    callerSessionId: 's',
    params: {},
    itemUid: 'u1',
    item: 12,
    title: 't',
    at: 1,
    tries: 0
  })

describe('Undo', () => {
  it('a waiting start leaves the line and the item goes back', async () => {
    waiting()
    const putBack = vi.fn()
    const result = await undoItem({ item: item(), assistantChatId: 'assistant-chat', putBack })
    expect(result).toMatchObject({ status: 'planned', removedFromLine: 1 })
    expect(readAssistantQueue()).toEqual([])
    expect(putBack).toHaveBeenCalledTimes(1)
  })

  it('a running worker is stopped (its helpers go with it) and the item goes back; the answer says no file was deleted', async () => {
    const stop = vi.fn(async () => ({ state: 'stopped' }))
    const putBack = vi.fn()
    const result = await undoItem({
      item: item([link('d1', 'working')]),
      assistantChatId: 'assistant-chat',
      putBack,
      stop,
      workspaceOf: () => 'C:\\work\\page'
    })
    expect(stop).toHaveBeenCalledWith('d1')
    expect(result).toMatchObject({
      status: 'planned',
      stopped: ['d1'],
      filesStay: 'C:\\work\\page'
    })
    expect(result.say).toContain('No files were deleted')
    expect(putBack).toHaveBeenCalled()
  })

  it('an already finished worker is not stopped; the item still goes back', async () => {
    const stop = vi.fn()
    const putBack = vi.fn()
    const result = await undoItem({
      item: item([link('d1', 'completed')]),
      assistantChatId: 'assistant-chat',
      putBack,
      stop
    })
    expect(stop).not.toHaveBeenCalled()
    expect(result.status).toBe('planned')
  })

  it('pressed twice does no harm', async () => {
    const stop = vi.fn(async () => ({ state: 'stopped' }))
    const putBack = vi.fn()
    const deps = { assistantChatId: 'assistant-chat', putBack, stop }
    await undoItem({ ...deps, item: item([link('d1', 'working')]) })
    const again = await undoItem({ ...deps, item: item([link('d1', 'stopped')]) })
    expect(again.status).toBe('planned')
    expect(stop).toHaveBeenCalledTimes(1)
  })

  it('a worker that does not stop leaves the item in progress and says so', async () => {
    const putBack = vi.fn()
    const result = await undoItem({
      item: item([link('d1', 'working')]),
      assistantChatId: 'assistant-chat',
      putBack,
      stop: async () => ({ state: 'still_running' })
    })
    expect(result).toMatchObject({ status: 'in_progress', notStopped: ['d1'] })
    expect(result.say).toContain('stays in progress')
    expect(putBack).not.toHaveBeenCalled()
  })

  it('a stop that throws counts as not stopped', async () => {
    const putBack = vi.fn()
    const result = await undoItem({
      item: item([link('d1', 'working')]),
      assistantChatId: 'assistant-chat',
      putBack,
      stop: async () => {
        throw new Error('x')
      }
    })
    expect(result.status).toBe('in_progress')
  })

  it('an item that is not the tree’s is refused; a job given to an instance counts, and ends with the undo', async () => {
    const putBack = vi.fn()
    await expect(
      undoItem({ item: item([], 'someone-elses'), assistantChatId: 'assistant-chat', putBack })
    ).rejects.toThrow(/not part of the Assistant/)
    updateAssistantBook((book) => {
      book.jobs.push({ itemUid: 'u1', instanceSessionId: 'home-2', at: 1, nudges: 0 })
    })
    await undoItem({ item: item([], 'someone-elses'), assistantChatId: 'assistant-chat', putBack })
    expect(readAssistantBook().jobs).toEqual([])
  })
})
