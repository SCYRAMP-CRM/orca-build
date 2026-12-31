// Queued messages sent together: whose the one message is.
import { describe, expect, it } from 'vitest'
import type { AgentJournalTypedBy } from '../../../shared/agent-session/journal/agent-journal-typed-by'
import { queueBatchSpeaker } from './journal-queue-batch-speaker'
import type { QueuedMessageRow } from './queued-messages/queued-message-table'

const cards = (...typedBy: (AgentJournalTypedBy | undefined)[]): QueuedMessageRow[] =>
  typedBy.map(
    (stamp) =>
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the body's stamp is read.
      ({
        body: { kind: 'message', role: 'user', blocks: [], ...(stamp ? { typedBy: stamp } : {}) }
      }) as unknown as QueuedMessageRow
  )

const window_: AgentJournalTypedBy = { by: 'host' }
const phone: AgentJournalTypedBy = { by: 'device', deviceId: 'p', own: true }
const stranger: AgentJournalTypedBy = { by: 'device', deviceId: 's', own: false }

describe('the typist of a batch of queued messages', () => {
  it('keeps the owner’s stamp when every card is theirs, the device’s before the window’s', () => {
    expect(queueBatchSpeaker(cards(window_, window_))).toEqual({ typedBy: window_ })
    expect(queueBatchSpeaker(cards(window_, phone))).toEqual({ typedBy: phone })
  })

  it('stamps nothing when one card carries no stamp', () => {
    expect(queueBatchSpeaker(cards(window_, undefined))).toEqual({})
  })

  it('is another’s or an agent’s when any card is', () => {
    expect(queueBatchSpeaker(cards(window_, stranger))).toEqual({ typedBy: stranger })
    expect(queueBatchSpeaker(cards(window_, { by: 'agent' }))).toEqual({
      typedBy: { by: 'agent' }
    })
  })
})
