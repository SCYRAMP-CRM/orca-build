import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { forgetHeldAssistantSettings, readAssistantSettings } from '../bot-assistant-settings'
import type { AssistantTreeContext } from './assistant-tree'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir, getAppPath: () => dir })
}))

/** Who started each job's chat: a job, a job of that job, jobs of a made and of an owner's Home, a job
 *  freed by the owner's own turn, and another bot's worker. */
const rows = [
  ['d1', 'job', null, 'assistant'],
  ['d2', 'nested', 'd1', 'job'],
  ['d3', 'made-job', null, 'made'],
  ['d4', 'home-job', null, 'home'],
  ['d5', 'free-job', null, 'made'],
  ['d6', 'other-worker', null, 'other-bot']
].map(([id, assignee, creator_dispatch_id, creator_orca_session_id]) => ({
  id: id!,
  assignee,
  creator_dispatch_id: creator_dispatch_id ?? null,
  creator_orca_session_id: creator_orca_session_id ?? null
}))
const instance = (sessionId: string, madeByAssistant: boolean) => ({
  sessionId,
  name: sessionId,
  subject: sessionId,
  madeByAssistant,
  createdAt: 1
})
const tree: AssistantTreeContext = {
  reader: {
    dispatchById: (id) => rows.find((row) => row.id === id),
    dispatchOfSession: (session) => rows.find((row) => row.assignee === session)
  },
  book: {
    instances: [instance('made', true), instance('home', false)],
    free: [{ dispatchId: 'd5', at: 1 }]
  },
  assistantSessionId: 'assistant',
  canonical: (id) => (id === 'job-cleared' ? 'job' : id)
}
vi.mock('./assistant-context', () => ({
  assistantInUse: () => true,
  assistantTreeContext: () => tree,
  treeReaderOf: () => tree.reader,
  pendingFree: new Set<string>()
}))
vi.mock('../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id', () => ({
  createChatOrcaSessionIdResolver: () => (id: string) => tree.canonical(id)
}))
vi.mock('./assistant-book', () => ({ loadAssistantBook: async () => tree.book }))

import { assistantSessionHold } from './assistant-hold-host'
import { moveAssistantJobsToFullAccess, noteChosenAccess } from './assistant-job-permissions'
import { isAssistantSpawned } from './assistant-tree'

const lead = { id: 'b1', name: 'Lead Bot', chatSessionId: 'home', homes: [] }
const runtime = assistantFixture<
  Parameters<typeof assistantSessionHold>[0] & Parameters<typeof moveAssistantJobsToFullAccess>[0]
>({
  bots: { list: () => [{ ...lead, assistantChat: { sessionId: 'assistant' } }] },
  getOrchestrationDb: () => ({})
})

const SPAWNED = ['job', 'nested', 'made-job', 'home-job', 'made']
const LEFT = ['assistant', 'home', 'free-job', 'other-worker', 'plain-chat']

const modes = new Map<string, string | undefined>()
let failing = false
const store: Parameters<typeof moveAssistantJobsToFullAccess>[1] = assistantFixture({
  readOnly: false,
  listRecords: () =>
    [...modes.keys()].map((sessionId) => ({ sessionId, permissionMode: modes.get(sessionId) })),
  lineageRevision: () => undefined,
  listConversations: () => [],
  deletedChats: { hasSession: () => false },
  isSessionUnreadable: () => false,
  replaceSavedPermissionModes: async (next: ReadonlyMap<string, string>) => {
    if (failing) {
      throw new Error('the database is busy')
    }
    for (const [sessionId, mode] of next) {
      modes.set(sessionId, mode)
    }
  }
})
const install = (saved: Record<string, string | undefined>) => {
  modes.clear()
  for (const [sessionId, mode] of Object.entries(saved)) {
    modes.set(sessionId, mode)
  }
}
const move = () => moveAssistantJobsToFullAccess(runtime, store)
const all = (mode: string) =>
  Object.fromEntries([...SPAWNED, ...LEFT].map((sessionId) => [sessionId, mode]))
const written = () => JSON.parse(readFileSync(join(dir, 'assistant-job-permissions.json'), 'utf8'))
const settings = (more: Record<string, unknown> = {}) => {
  writeFileSync(join(dir, 'assistant-chat.json'), JSON.stringify({ enabled: true, ...more }))
  forgetHeldAssistantSettings()
  // As `assistantInUse` does in the app before anything asks about the switch.
  readAssistantSettings()
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-job-permissions-'))
  failing = false
  settings()
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('what the Assistant started', () => {
  it('is its jobs at any depth and the instances it made, not the owner’s Home or other bots', () => {
    expect(SPAWNED.filter((id) => isAssistantSpawned(tree, id))).toEqual(SPAWNED)
    expect(LEFT.filter((id) => isAssistantSpawned(tree, id))).toEqual([])
  })
  it('has no extra check, so no refusal and no held question; an owner’s Home chat keeps it', async () => {
    for (const id of ['job', 'nested', 'made-job', 'made']) {
      expect(await assistantSessionHold(runtime, id)).toBeNull()
    }
    expect(await assistantSessionHold(runtime, 'home')).not.toBeNull()
  })
  it('a made instance launched before the book named it is still not checked', async () => {
    tree.book.instances.shift()
    const hold = await assistantSessionHold(runtime, 'home')
    tree.book.instances.unshift(instance('made', true))
    tree.book.instances[1] = instance('home', true)
    const out = await hold!.hook(
      assistantFixture({
        hook_event_name: 'PreToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'git push' },
        cwd: dir
      }),
      'id',
      { signal: new AbortController().signal }
    )
    tree.book.instances[1] = instance('home', false)
    expect(out).toEqual({})
    expect(hold!.isTreeWorker()).toBe(false)
  })
  it('gets the check back with the one switch on', async () => {
    settings({ holdJobs: true })
    expect((await assistantSessionHold(runtime, 'job'))?.isTreeWorker()).toBe(true)
    expect(await assistantSessionHold(runtime, 'made')).not.toBeNull()
  })
})

describe('the one move of older jobs to Full access', () => {
  it('moves only what the Assistant started, and writes down each chat with its old value', async () => {
    install({ ...all('ask'), nested: undefined, 'made-job': 'own' })
    await move()
    for (const id of SPAWNED) {
      expect(modes.get(id)).toBe('full-access')
    }
    for (const id of LEFT) {
      expect(modes.get(id)).toBe('ask')
    }
    const { moved, changed } = written()
    expect(moved).toBe(true)
    expect(
      Object.fromEntries(
        changed.map((e: { sessionId: string; old: unknown }) => [e.sessionId, e.old])
      )
    ).toEqual({ job: 'ask', nested: null, 'made-job': 'own', 'home-job': 'ask', made: 'ask' })
  })
  it('runs once: an Ask picked afterwards stays through every later start', async () => {
    install(all('ask'))
    await move()
    modes.set('job', 'ask')
    await move()
    expect(modes.get('job')).toBe('ask')
  })
  it('leaves a chosen mode: by hand, through the Assistant, or a mode other than Ask', async () => {
    install({ ...all('ask'), 'made-job': 'accept-edits' })
    await noteChosenAccess(runtime, 'job', 'person')
    await noteChosenAccess(runtime, 'made', 'owner-through-assistant')
    await move()
    expect([modes.get('job'), modes.get('made'), modes.get('made-job')]).toEqual([
      'ask',
      'ask',
      'accept-edits'
    ])
    expect(modes.get('nested')).toBe('full-access')
  })
  it('never takes a choice made through the Assistant for the Assistant chat', async () => {
    await noteChosenAccess(runtime, 'job', 'owner-through-assistant')
    await noteChosenAccess(runtime, 'assistant', 'owner-through-assistant')
    expect(written().chosen).toEqual({ job: 'owner-through-assistant' })
  })
  it('finishes at the next start what a failed write left, without listing a chat twice', async () => {
    install(all('ask'))
    failing = true
    await move()
    expect(written().moved).toBe(false)
    expect(modes.get('nested')).toBe('ask')
    failing = false
    await move()
    expect(modes.get('nested')).toBe('full-access')
    expect(written().moved).toBe(true)
    expect(written().changed).toHaveLength(SPAWNED.length)
  })
  it('reads a pick made before this start from disk before it changes anything', async () => {
    install(all('ask'))
    writeFileSync(
      join(dir, 'assistant-job-permissions.json'),
      JSON.stringify({ moved: false, changed: [], chosen: { job: 'person' } })
    )
    await move()
    expect(modes.get('job')).toBe('ask')
    expect(modes.get('nested')).toBe('full-access')
  })
  it('takes a cleared job chat for the job it was', async () => {
    install({ 'job-cleared': 'ask' })
    await move()
    expect(modes.get('job-cleared')).toBe('full-access')
  })
  it('changes nothing with the check on, or when its record cannot be read', async () => {
    install(all('ask'))
    settings({ holdJobs: true })
    await move()
    settings()
    writeFileSync(join(dir, 'assistant-job-permissions.json'), 'not json')
    await move()
    expect([...modes.values()].every((mode) => mode === 'ask')).toBe(true)
  })
})
