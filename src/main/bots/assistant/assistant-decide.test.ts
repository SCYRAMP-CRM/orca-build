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
  typedBy?: object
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

const host = { typedBy: { by: 'host' } }
const run = (hold: number, decision: 'yes' | 'no') =>
  assistantDecide(assistantFixture({}), assistantFixture({ runtime: {} }), 'assistant-session', {
    hold,
    decision
  })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'assistant-decide-'))
  answered.length = 0
  holds = holds.length === 2 ? holds : holds
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('assistant_decide', () => {
  it('no works at once, without any message of the owner', async () => {
    chat = []
    expect(await run(3, 'no')).toMatchObject({ decided: true, decision: 'no', hold: 3 })
    expect(answered).toHaveLength(1)
    expect(answered[0]).toMatchObject([
      { dispatch: 'd3', prompt: 'ap3', decision: 'deny' },
      {},
      { answeredBy: 'person' }
    ])
  })

  it('yes needs the owner’s own message that names the hold', async () => {
    chat = [{ id: 'c1', at: 200, role: 'user', text: 'yes, hold 3', ...host }]
    expect(await run(3, 'yes')).toMatchObject({ decided: true, decision: 'yes' })
    expect(answered[0]).toMatchObject([
      { dispatch: 'd3', prompt: 'ap3', decision: 'allow' },
      {},
      { answeredBy: 'person', reason: null }
    ])
  })

  it('a yes the model made up (no message of the owner) is refused', async () => {
    chat = [{ id: 'a1', at: 150, role: 'assistant', text: 'Hold 3: send the email to Ravi?' }]
    const result = await run(3, 'yes')
    expect(result).toMatchObject({ decided: false, reason: 'no_owner_message' })
    expect(answered).toHaveLength(0)
  })

  it('the same yes cannot be used twice', async () => {
    chat = [{ id: 'c9', at: 200, role: 'user', text: 'yes, hold 3', ...host }]
    expect(await run(3, 'yes')).toMatchObject({ decided: true })
    expect(await run(3, 'yes')).toMatchObject({ decided: false, reason: 'already_used' })
    expect(answered).toHaveLength(1)
  })

  it('a yes from a device that is not the owner’s does not count', async () => {
    chat = [
      {
        id: 'c2',
        at: 200,
        role: 'user',
        text: 'yes, hold 3',
        typedBy: { by: 'device', deviceId: 'x', own: false }
      }
    ]
    expect(await run(3, 'yes')).toMatchObject({ decided: false, reason: 'no_owner_message' })
  })

  it('a yes that waited in the queue has no proven sender and does not count', async () => {
    chat = [{ id: 'c3', at: 200, role: 'user', text: 'yes, hold 3', queued: true, ...host }]
    expect(await run(3, 'yes')).toMatchObject({ decided: false, reason: 'no_owner_message' })
    expect(answered).toHaveLength(0)
  })

  it('a message sent by an agent through the CLI is not the owner’s', async () => {
    chat = [
      {
        id: 'c4',
        at: 200,
        role: 'user',
        text: 'yes, hold 3',
        source: 'agent',
        typedBy: { by: 'agent' }
      }
    ]
    expect(await run(3, 'yes')).toMatchObject({ decided: false })
    expect(answered).toHaveLength(0)
  })

  it('a hold that is not open is not decided', async () => {
    chat = [{ id: 'c5', at: 200, role: 'user', text: 'yes, hold 9', ...host }]
    expect(await run(9, 'yes')).toMatchObject({ decided: false, reason: 'no_such_hold' })
  })

  it('with two holds open, "yes, hold 2" does not approve hold 3', async () => {
    chat = [{ id: 'c6', at: 200, role: 'user', text: 'yes, hold 2', ...host }]
    expect(await run(3, 'yes')).toMatchObject({ decided: false, reason: 'names_other_hold' })
    expect(answered).toHaveLength(0)
  })
})
