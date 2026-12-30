import { assistantFixture } from '../../../shared/bots/assistant-test-fixture'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'

let dir = ''
vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => dir })
}))

const answered: unknown[] = []
vi.mock('../../runtime/rpc/methods/orchestration/worker/worker-approval-answer', () => ({
  answerWorkerApproval: async (...args: unknown[]) => {
    answered.push(args)
    return { ok: true }
  }
}))

type Msg = {
  id: string
  at: number
  role: 'user' | 'assistant'
  text: string
  typedBy?: ReturnType<typeof typedByOf>
  queued?: boolean
  source?: 'user' | 'agent'
}
let chat: Msg[] = []
vi.mock('../bot-chat-session', () => ({
  requireStructuredHost: async () => ({
    journalReads: async () => ({
      operationWindow: async () => ({
        snapshot: {
          items: chat.map((m, i) => ({
            itemId: agentJournalSubmissionKey(m.id),
            revision: 1,
            sequence: i + 1,
            observedAt: m.at,
            body: {
              kind: 'message',
              role: m.role,
              blocks: [{ type: 'text', text: m.text }],
              ...(m.typedBy ? { typedBy: m.typedBy } : {})
            }
          })),
          submissions: chat
            .filter((m) => m.role === 'user')
            .map((m) => ({
              clientMessageId: m.id,
              source: { kind: m.source ?? 'user' },
              ...(m.queued ? { queuedMessageId: 'q1' } : {})
            }))
        }
      })
    })
  })
}))

let holds = [
  {
    number: 3,
    at: 100,
    approvalId: 'ap3',
    dispatchId: 'd3',
    say: 'Send an email to Ravi',
    command: null
  },
  { number: 2, at: 100, approvalId: 'ap2', dispatchId: 'd2', say: 'Push main', command: 'git push' }
]
vi.mock('./assistant-holds', () => ({ readOpenHolds: () => holds }))

import { assistantDecide } from './assistant-decide'
import { typedByOf } from '../../runtime/rpc/callers/rpc-caller-typed-by'

// Made-up accounts only. The typed-by stamp is made by the host's own code from the device and the accounts.
const stampFor = (claim: { id: string; name: string } | null) =>
  typedByOf(
    assistantFixture({
      caller: { kind: 'paired-device', deviceId: 'device-1' },
      clientKind: 'web',
      deviceSelf: { orcaAccount: () => claim },
      runtime: {
        pairedDeviceAccount: (_deviceId: string, connection: unknown) => connection,
        getConnectorCloud: () => ({ signedInAccount: () => 'acct-owner-made-up' })
      }
    })
  )

const run = (hold: number) =>
  assistantDecide(assistantFixture({}), assistantFixture({ runtime: {} }), 'assistant-session', {
    hold,
    decision: 'yes'
  })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-decide-device-'))
  answered.length = 0
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('a typed "yes, hold N" at server level, by whose device typed it', () => {
  it('is accepted from the owner’s own browser signed in with their Orca account', async () => {
    const typedBy = stampFor({ id: 'acct-owner-made-up', name: 'Owner (made up)' })
    expect(typedBy).toMatchObject({ by: 'device', own: true })
    chat = [{ id: 'd1', at: 200, role: 'user', text: 'yes, hold 3', typedBy: typedBy }]
    expect(await run(3)).toMatchObject({ decided: true, decision: 'yes' })
    expect(answered).toHaveLength(1)
  })

  it('is refused from a colleague’s device, signed in as another account', async () => {
    const typedBy = stampFor({ id: 'acct-colleague-made-up', name: 'Colleague (made up)' })
    expect(typedBy).toMatchObject({ by: 'device', own: false })
    chat = [{ id: 'd2', at: 200, role: 'user', text: 'yes, hold 3', typedBy: typedBy }]
    expect(await run(3)).toMatchObject({ decided: false, reason: 'no_owner_message' })
    expect(answered).toHaveLength(0)
  })

  it('is refused from a browser with no Orca account, which Orca cannot place as the owner’s', async () => {
    const typedBy = stampFor(null)
    expect(typedBy).toEqual({ by: 'device', deviceId: 'device-1' })
    chat = [{ id: 'd3', at: 200, role: 'user', text: 'yes, hold 3', typedBy: typedBy }]
    expect(await run(3)).toMatchObject({ decided: false, reason: 'no_owner_message' })
    expect(answered).toHaveLength(0)
  })

  it('a colleague’s later message does not undo the owner’s earlier yes, and does not stand in for it', async () => {
    const owner = stampFor({ id: 'acct-owner-made-up', name: 'Owner (made up)' })
    const other = stampFor({ id: 'acct-colleague-made-up', name: 'Colleague (made up)' })
    chat = [
      { id: 'd4', at: 200, role: 'user', text: 'yes, hold 3', typedBy: owner },
      { id: 'd5', at: 210, role: 'user', text: 'no', typedBy: other }
    ]
    // Only the owner's own messages are read: the newest of those is the yes.
    expect(await run(3)).toMatchObject({ decided: true })
  })
})
