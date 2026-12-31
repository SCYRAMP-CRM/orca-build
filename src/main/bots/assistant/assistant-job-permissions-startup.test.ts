// @orca-isolated-worker -- Installs the real chat host over a real record store and SQL worker.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  agentSessionLeaseFixture,
  agentSessionRecordFixture
} from '../../../shared/agent-session/lifecycle/records/agent-session-record.test-fixture'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  closeTestAgentSessionDatabase,
  ensureTestStructuredAgentSessionHost
} from '../../runtime/agent-session/records/agent-session-record-store-test-harness'
import { seedTestAgentSessionRecordStore } from '../../runtime/agent-session/records/agent-session-record-store-persistence.test-fixture'
import { stopStructuredAgentSessionRuntime } from '../../runtime/agent-session/installation/structured-agent-session-runtime'
import type { StructuredAgentSessionRuntimeDeps } from '../../runtime/agent-session/installation/structured-agent-session-runtime-contract'
import { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { forgetHeldAssistantSettings } from '../bot-assistant-settings'
import { forgetHeldAssistantBook } from './assistant-book'
import { moveAssistantJobsToFullAccess, noteChosenAccess } from './assistant-job-permissions'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', async (original) => ({
  ...(await original<object>()),
  getAppEnvironment: () => ({
    getPath: () => dir,
    getAppPath: () => dir,
    getVersion: () => '1.0.0'
  })
}))

const assistant = '11111111-1111-4111-8111-111111111111'
const job = '22222222-2222-4222-8222-222222222222'
const other = '33333333-3333-4333-8333-333333333333'
let db: OrchestrationDb
const runtime = assistantFixture<Parameters<typeof moveAssistantJobsToFullAccess>[0]>({
  bots: { list: () => [{ assistantChat: { sessionId: assistant } }] },
  getOrchestrationDb: () => db
})

const asking = (sessionId: string) => ({
  ...agentSessionRecordFixture(
    agentSessionLeaseFixture({ sessionId, claimStatus: 'released', ownerProcess: null })
  ),
  permissionMode: 'ask'
})

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-job-startup-'))
  writeFileSync(join(dir, 'assistant-chat.json'), JSON.stringify({ enabled: true }))
  forgetHeldAssistantSettings()
  forgetHeldAssistantBook()
  db = new OrchestrationDb(':memory:')
  const task = db.createTask({ runId: 'run_legacy_local', spec: 'a job' })
  const dispatch = db.createDispatchContext({
    taskId: task.id,
    assigneeHandle: 'job',
    creator: { kind: 'system' },
    maxDepth: 5
  })
  db.db
    .prepare(
      'UPDATE dispatch_contexts SET assignee_orca_session_id = ?, creator_orca_session_id = ? WHERE id = ?'
    )
    .run(job, assistant, dispatch.id)
  await seedTestAgentSessionRecordStore(dir, { records: [asking(job), asking(other)] })
})

afterEach(async () => {
  await stopStructuredAgentSessionRuntime()
  await closeTestAgentSessionDatabase(dir)
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** One start of Orca, as far as the chat host's install. */
async function start(beforeSettling?: () => void) {
  await stopStructuredAgentSessionRuntime()
  const host = await ensureTestStructuredAgentSessionHost(
    assistantFixture<StructuredAgentSessionRuntimeDeps>({
      stateDirectory: dir,
      hostId: 'local',
      teammateHomeBots: () => [],
      claimKeyId: 'key-1',
      logger: { warn: () => {}, error: () => {} },
      resolveWorkspacePath: async () => dir,
      resolveLaunchArgs: () => [],
      resolveClaudeAuthPolicy: () => ({ account: 'system' }),
      settleSavedPermissionModes: async (store) => {
        // Nothing can start or resume yet: there is no host to ask.
        expect(getStructuredAgentSessionHost()).toBeNull()
        const replace = store.replaceSavedPermissionModes
        if (beforeSettling) {
          store.replaceSavedPermissionModes = async () => {
            store.replaceSavedPermissionModes = replace
            beforeSettling()
            throw new Error('the database is busy')
          }
        }
        await moveAssistantJobsToFullAccess(runtime, store)
        store.replaceSavedPermissionModes = replace
      }
    })
  )
  return (sessionId: string) => host.deps.store.getRecord(sessionId)?.permissionMode
}
const moved = (): boolean =>
  JSON.parse(readFileSync(join(dir, 'assistant-job-permissions.json'), 'utf8')).moved

it('moves an older job before there is a host, and a pick of Ask made after it stays', async () => {
  const first = await start()
  expect([first(job), first(other), moved()]).toEqual(['full-access', 'ask', true])
  const host = getStructuredAgentSessionHost()!
  await host.deps.store.replaceSessionOptions({
    sessionId: job,
    fence: host.deps.store.getRecord(job)!.lease.runtimeFence,
    permissionMode: 'ask',
    now: 1_800_000_000_000
  })
  await noteChosenAccess(runtime, job, 'person')
  const second = await start()
  expect([second(job), moved()]).toEqual(['ask', true])
})

it('does not count a failed write as done, and does it at the next start', async () => {
  const failed = vi.fn()
  const first = await start(failed)
  expect(failed).toHaveBeenCalled()
  expect([first(job), moved()]).toEqual(['ask', false])
  const second = await start()
  expect([second(job), moved()]).toEqual(['full-access', true])
})
