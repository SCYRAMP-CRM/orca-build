// A choice made while the record of choices cannot be read must not be lost: the next move of older
// jobs would otherwise undo it.
import { existsSync, mkdtempSync, promises, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))
vi.mock('../bot-assistant-settings', () => ({
  loadAssistantSettings: async () => ({ holdJobs: false })
}))
vi.mock('./assistant-book', () => ({
  loadAssistantBook: async () => ({ instances: [], free: [] })
}))
vi.mock('./assistant-context', () => ({ treeReaderOf: () => ({}), pendingFree: new Set() }))
vi.mock('./assistant-tree', () => ({
  isAssistantSpawned: (_tree: unknown, id: string) => id.startsWith('job')
}))
vi.mock('../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id', () => ({
  createChatOrcaSessionIdResolver: () => (id: string) => id
}))

import { moveAssistantJobsToFullAccess, noteChosenAccess } from './assistant-job-permissions'

const runtime = assistantFixture<Parameters<typeof moveAssistantJobsToFullAccess>[0]>({
  bots: { list: () => [{ assistantChat: { sessionId: 'assistant' } }] },
  getOrchestrationDb: () => ({})
})
const modes = new Map<string, string>()
const store: Parameters<typeof moveAssistantJobsToFullAccess>[1] = assistantFixture({
  readOnly: false,
  listRecords: () =>
    [...modes.keys()].map((sessionId) => ({ sessionId, permissionMode: modes.get(sessionId) })),
  lineageRevision: () => undefined,
  listConversations: () => [],
  deletedChats: { hasSession: () => false },
  isSessionUnreadable: () => false,
  replaceSavedPermissionModes: async (next: ReadonlyMap<string, string>) => {
    for (const [sessionId, mode] of next) {
      modes.set(sessionId, mode)
    }
  }
})
const move = () => moveAssistantJobsToFullAccess(runtime, store)
const record = () => join(dir, 'assistant-job-permissions.json')
const aside = () => join(dir, 'assistant-job-picks.jsonl')

/** The record cannot be read while this runs, as with a file another program holds. */
async function whileBusy(run: () => Promise<void>): Promise<void> {
  const real = promises.readFile.bind(promises)
  const spy = vi.spyOn(promises, 'readFile').mockImplementation(
    assistantFixture(async (path: string, options: BufferEncoding) => {
      if (path === record()) {
        throw Object.assign(new Error('EBUSY: busy'), { code: 'EBUSY' })
      }
      return real(path, options)
    })
  )
  try {
    await run()
  } finally {
    spy.mockRestore()
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-picks-aside-'))
  modes.clear()
  modes.set('job-picked', 'ask').set('job-other', 'ask')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

describe('a choice made while the record cannot be read', () => {
  it('survives a move skipped at that start: the next start leaves the job asking', async () => {
    writeFileSync(record(), JSON.stringify({ moved: false, changed: [], chosen: {} }))
    await whileBusy(async () => {
      await move()
      await noteChosenAccess(runtime, 'job-picked', 'person')
    })
    expect(modes.get('job-other')).toBe('ask')
    expect(existsSync(aside())).toBe(true)
    await move()
    expect(modes.get('job-picked')).toBe('ask')
    expect(modes.get('job-other')).toBe('full-access')
    expect(JSON.parse(readFileSync(record(), 'utf8')).chosen).toEqual({ 'job-picked': 'person' })
    expect(existsSync(aside())).toBe(false)
  })

  it('is taken in with the next choice, the newer one of a chat winning', async () => {
    writeFileSync(record(), 'not json')
    await noteChosenAccess(runtime, 'job-picked', 'person')
    await noteChosenAccess(runtime, 'job-other', 'person')
    writeFileSync(record(), JSON.stringify({ moved: true, changed: [], chosen: {} }))
    await noteChosenAccess(runtime, 'job-picked', 'owner-through-assistant')
    expect(JSON.parse(readFileSync(record(), 'utf8')).chosen).toEqual({
      'job-other': 'person',
      'job-picked': 'owner-through-assistant'
    })
  })

  it('fails out loud when it cannot be kept at all', async () => {
    writeFileSync(record(), 'not json')
    vi.spyOn(promises, 'appendFile').mockRejectedValue(new Error('the disk is full'))
    await expect(noteChosenAccess(runtime, 'job-picked', 'person')).rejects.toThrow(
      'the disk is full'
    )
  })
})
