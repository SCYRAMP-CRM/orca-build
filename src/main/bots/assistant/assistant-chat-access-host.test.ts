// The write and the card against the real chat host, with a stand-in agent: the envelope and
// fingerprint are taken, the card is answered once, and the saved mode outlasts a restart.
import { afterEach, expect, it, vi } from 'vitest'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { AgentJournalTypedBy } from '../../../shared/agent-session/journal/agent-journal-typed-by'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import {
  createQueuedMessageTestRig,
  QUEUED_RIG_CALLER,
  type QueuedMessageTestRig
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW,
  HOST_TEST_THREAD,
  hostTestMessage,
  hostTestOperationId
} from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { readTestHostJournal } from '../../native-chat/agent-session-journal/journal-observation.test-support'
import { eventually } from '../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { structuredAgentSessionMessageSendMutation } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { writeChatAccess } from './assistant-chat-access-write'
import { ownersTurn } from './assistant-owner-turn'
import { allowWaitingCard, readWaitingCards } from './assistant-waiting-cards'

let rig: QueuedMessageTestRig | undefined
const SESSION = 'assistant-access-chat'

afterEach(async () => {
  vi.useRealTimers()
  setStructuredAgentSessionHost(null)
  await rig?.dispose()
  rig = undefined
})

/** A running turn that waits on one permission card. */
async function chatWithACard(current: QueuedMessageTestRig, opener?: string): Promise<void> {
  const id = opener ?? (await current.workingSend())
  await current.settleAccepted(id, 'turn-1')
  current.providerEvents().appendLifecycleBatch!(
    'turn-1:card',
    [
      {
        kind: 'item',
        identity: { provider: 'codex', threadId: HOST_TEST_THREAD, turnId: 'turn-1', ordinal: 0 },
        body: {
          kind: 'turn',
          turnId: 'turn-1',
          userItemId: agentJournalSubmissionKey(id),
          state: 'running',
          startedAt: HOST_TEST_NOW
        },
        turnScope: AGENT_JOURNAL_THREAD_SCOPE
      },
      {
        kind: 'item',
        identity: { provider: 'codex', threadId: HOST_TEST_THREAD, turnId: 'turn-1', ordinal: 1 },
        body: {
          kind: 'approval',
          title: 'Run a command',
          toolName: 'Bash',
          detail: 'ls',
          options: [
            { id: 'once', label: 'Allow once', intent: 'allow_once' },
            { id: 'no', label: 'Deny', intent: 'reject_once' }
          ],
          resolution: {
            state: 'pending',
            selectedOptionId: null,
            resolvedBy: null,
            resolvedAt: null
          }
        },
        turnScope: AGENT_JOURNAL_THREAD_SCOPE
      }
    ],
    { lifecycle: true }
  )
  await current.host.flushStreamedEvents(SESSION)
}

/** A message sent as the app, or as `orca agent send`, would send it. */
async function say(current: QueuedMessageTestRig, by: 'host' | 'agent'): Promise<string> {
  const clientOperationId = hostTestOperationId()
  const typedBy: AgentJournalTypedBy = by === 'host' ? { by: 'host' } : { by: 'agent' }
  const sent = await current.host.send(QUEUED_RIG_CALLER, {
    ...structuredAgentSessionMessageSendMutation({
      sessionId: SESSION,
      clientOperationId,
      expectedRuntimeFence: 1,
      body: { ...hostTestMessage(`from ${by}`), typedBy }
    }),
    userSend: true
  })
  expect(sent).toMatchObject({ ok: true })
  return clientOperationId
}

const whoseTurn = async (current: QueuedMessageTestRig) => {
  const { items, submissions } = await readTestHostJournal(current.host, SESSION)
  return ownersTurn(items, submissions)
}

const savedMode = (current: QueuedMessageTestRig) =>
  current.host.deps.store.getRecord(SESSION)?.permissionMode

it('saves the mode, lets the waiting card through once, and keeps the mode over a restart', async () => {
  // The test host's clock is fixed; an operation ID carries the time it was made.
  vi.useFakeTimers({ toFake: ['Date'], now: HOST_TEST_NOW })
  rig = await createQueuedMessageTestRig({ sessionId: SESSION })
  setStructuredAgentSessionHost(rig.host)
  await chatWithACard(rig)

  const { cards } = await readWaitingCards(rig.host, SESSION)
  expect(cards).toEqual([expect.objectContaining({ kind: 'allow', optionId: 'once' })])
  expect(await writeChatAccess(rig.host, SESSION, 'full-access', 'assistant-access:a')).toBeNull()
  expect(savedMode(rig)).toBe('full-access')
  // Saving the mode alone leaves the card, as a pick by hand does today.
  expect((await readWaitingCards(rig.host, SESSION)).cards).toHaveLength(1)

  const card = cards[0]!
  if (card.kind !== 'allow') {
    throw new Error('not an Allow card')
  }
  expect(await allowWaitingCard(rig.host, SESSION, card, 'assistant-access:a')).toBe(true)
  expect((await readWaitingCards(rig.host, SESSION)).cards).toEqual([])
  const { items } = await readTestHostJournal(rig.host, SESSION)
  expect(items.find((item) => item.itemId === card.itemId)?.body).toMatchObject({
    resolution: { state: 'resolved', selectedOptionId: 'once' }
  })

  await rig.quitRestartHostProcess()
  setStructuredAgentSessionHost(rig.host)
  expect(savedMode(rig)).toBe('full-access')
  expect(await writeChatAccess(rig.host, SESSION, 'ask', 'assistant-access:a')).toBeNull()
  await rig.quitRestartHostProcess()
  expect(savedMode(rig)).toBe('ask')
})

it('reads a turn the owner started as theirs, until another’s message is steered into it', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: HOST_TEST_NOW })
  rig = await createQueuedMessageTestRig({ sessionId: SESSION })
  const current = rig
  setStructuredAgentSessionHost(current.host)
  const opener = await say(current, 'host')
  await eventually(async () => {
    if (current.host.collaboratorsForTests().sessions.get(SESSION)?.child?.phase === 'starting') {
      await current.proveStart()
    }
    expect((await readTestHostJournal(current.host, SESSION)).submissions).toHaveLength(1)
  })
  await current.settleAccepted(opener, 'turn-1')
  await chatWithACard(current, opener)
  expect(await whoseTurn(current)).toBe(true)

  // Queued behind the card, it is not yet part of the turn.
  await say(current, 'agent')
  expect(await whoseTurn(current)).toBe(true)

  // Steered in, it is: at once, before the agent says it has read it.
  const { cards } = await readWaitingCards(current.host, SESSION)
  const card = cards[0]!
  if (card.kind !== 'allow') {
    throw new Error('not an Allow card')
  }
  await allowWaitingCard(current.host, SESSION, card, 'assistant-access:a')
  await say(current, 'agent')
  await eventually(async () => expect(await whoseTurn(current)).toBe(false))
})
