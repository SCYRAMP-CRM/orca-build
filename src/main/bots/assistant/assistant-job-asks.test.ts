import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'

const world = vi.hoisted(() => ({
  userData: '',
  mode: 'ask',
  spawned: new Set<string>(),
  answered: new Array<string>()
}))
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => world.userData })
}))
vi.mock('./assistant-context', () => ({
  // 'job-2' is what 'job' became after /clear.
  loadAssistantTreeContext: async () => ({
    canonical: (id: string) => (id === 'job-2' ? 'job' : id)
  })
}))
vi.mock('../../runtime/orchestration/addressing/session-lineage/canonical-orca-session-id', () => ({
  createChatOrcaSessionIdResolver: () => (id: string) => id
}))
vi.mock('./assistant-tree', () => ({
  isAssistantSpawned: (_tree: unknown, id: string) => world.spawned.has(id)
}))
vi.mock('../../native-chat/agent-session-wire/host/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({
    deps: {
      store: {
        getRecord: () => ({ permissionMode: world.mode }),
        getConversation: () => ({ currentFence: 1 })
      }
    },
    approvalPrompt: async () => ({
      revision: 1,
      body: {
        kind: 'approval',
        title: 'Run a command',
        detail: null,
        toolName: 'Bash',
        resolution: { state: 'pending' },
        options: [{ id: 'once', label: 'Allow once', intent: 'allow_once' }]
      }
    }),
    respondToPrompt: async (caller: { callerKey: string }) => {
      world.answered.push(caller.callerKey)
      return { ok: true, value: { resolution: { resolvedBy: caller.callerKey } } }
    }
  })
}))
vi.mock('../../runtime/orchestration/mailbox/routing/structured-session-mail-target', () => ({
  structuredMailboxCustody: () => ({ sessionId: 'job' })
}))
vi.mock('../../runtime/orchestration/workers/approvals/worker-approval-report', () => ({
  closeReportedApproval: () => {}
}))
vi.mock('../../runtime/orchestration/workers/turn-stops/worker-turn-stop-report', () => ({
  reportWorkerApprovalClosed: () => {},
  stopReportId: () => ''
}))

import { answerWorkerApproval } from '../../runtime/rpc/methods/orchestration/worker/worker-approval-answer'
import { assistantJobAsksByChoice } from './assistant-job-asks'
import { noteChosenAccess } from './assistant-job-permissions'

const userData = mkdtempSync(join(tmpdir(), 'assistant-job-asks-'))
afterAll(() => rmSync(userData, { recursive: true, force: true }))

const runtime = assistantFixture<Parameters<typeof assistantJobAsksByChoice>[0]>({
  bots: { list: () => [{ assistantChat: { sessionId: 'assistant' } }] },
  getOrchestrationDb: () => ({
    getDispatchContextById: () => ({
      id: 'd1',
      task_id: 't1',
      assignee_handle: 'worker',
      status: 'dispatched'
    })
  })
})
const asks = (id = 'job') => assistantJobAsksByChoice(runtime, id)

beforeEach(() => {
  world.userData = userData
  rmSync(join(userData, 'assistant-job-permissions.json'), { force: true })
  world.mode = 'ask'
  world.spawned = new Set(['job'])
  world.answered = []
})

describe('which jobs keep their cards for a person', () => {
  it.each(['person', 'owner-through-assistant'] as const)(
    'one set to ask by %s, also after /clear',
    async (by) => {
      expect(await asks()).toBe(false)
      await noteChosenAccess(runtime, 'job', by)
      expect(await asks()).toBe(true)
      expect(await asks('job-2')).toBe(true)
    }
  )

  it('not one in Full access, nor a worker the Assistant did not start', async () => {
    await noteChosenAccess(runtime, 'job', 'person')
    world.mode = 'full-access'
    expect(await asks()).toBe(false)
    world.mode = 'ask'
    world.spawned.clear()
    expect(await asks()).toBe(false)
  })

  it('leaves the card to a person when the record cannot be read', async () => {
    writeFileSync(join(userData, 'assistant-job-permissions.json'), 'not json')
    expect(await asks()).toBe(true)
  })
})

describe('answering such a card', () => {
  const answer = (decision: 'allow' | 'deny', answeredBy: 'coordinator' | 'person') =>
    answerWorkerApproval(
      assistantFixture({ dispatch: 'd1', prompt: 'card', decision }),
      { runtime: assistantFixture({ ...runtime, notifyMessageArrived: () => {} }) },
      { answeredBy, reason: null }
    )

  it('refuses an agent’s allow, and takes a person’s', async () => {
    await noteChosenAccess(runtime, 'job', 'person')
    await expect(answer('allow', 'coordinator')).rejects.toMatchObject({
      code: 'approval_requires_person'
    })
    expect(world.answered).toEqual([])
    await answer('allow', 'person').catch(() => {})
    expect(world.answered).toHaveLength(1)
  })

  it('takes an agent’s allow on a job nobody chose for, as before', async () => {
    await answer('allow', 'coordinator').catch(() => {})
    expect(world.answered).toHaveLength(1)
  })
})
