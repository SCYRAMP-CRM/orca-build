import { typedOnAnotherDevice } from '../../bots/bot-typed-in-orca'
import { spokenOf } from '../../../shared/agent-session/journal/agent-journal-spoken'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { QueuedMessageRow } from './queued-messages/queued-message-table'

/** Who gave a batch of cards sent as one message: the first card not typed by the owner decides, and one said aloud makes it spoken. When every card carries the owner's own stamp the message keeps one. */
export function queueBatchSpeaker(
  cards: readonly QueuedMessageRow[]
): Pick<AgentJournalMessageItem, 'typedBy' | 'spoken'> {
  // A device's stamp goes before the window's: it is the weaker proof of the two.
  const allOwners = cards.every(({ body }) => body.typedBy)
    ? (cards.find(({ body }) => body.typedBy?.by === 'device') ?? cards[0])?.body.typedBy
    : undefined
  const typedBy =
    cards.find(typedOnAnotherDevice)?.body.typedBy ??
    cards.find(({ body }) => body.typedBy?.by === 'agent')?.body.typedBy ??
    allOwners
  const spoken = cards.flatMap(({ body }) => (body.spoken ? [body.spoken] : []))
  return {
    ...(typedBy?.by === 'device'
      ? { typedBy: { by: 'device' as const, deviceId: typedBy.deviceId, own: typedBy.own } }
      : typedBy
        ? { typedBy }
        : {}),
    ...(spoken.length > 0
      ? {
          spoken: spokenOf(
            spoken.flatMap(({ call }) => call ?? []),
            spoken.flatMap(({ job }) => job ?? []).join('\n')
          )
        }
      : {})
  }
}
