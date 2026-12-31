// Whether the Assistant chat's running turn is one its owner started, and only the owner wrote into.
// Read from Orca's own journal: the message that opened the turn and every one steered into it, each
// stamped by the host with where it came from, never taken from its text. Agent mail, a worker's
// report, an automation, a wake-up, a restart's continue and an `orca` command carry no such stamp.
import type {
  AgentJournalMessageItem,
  AgentJournalRenderItem,
  AgentJournalSubmission
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import { isRunningAgentJournalTurn } from '../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { requireStructuredHost } from '../bot-structured-host'
import { isRootTurnRecord, isRootUserMessage, turnMessages } from '../bot-turn-messages'

export type OwnerTurnMessage = Pick<
  AgentJournalMessageItem,
  'from' | 'origin' | 'asker' | 'automationRun' | 'memorySource' | 'typedBy' | 'spoken'
>

/** A message a person wrote in the app, on a paired device or said aloud. A device known to be on
 *  another account is not the owner. */
export function isOwnersMessage(message: OwnerTurnMessage): boolean {
  if (
    message.from !== undefined ||
    message.origin !== undefined ||
    message.asker !== undefined ||
    message.automationRun !== undefined ||
    message.memorySource !== undefined
  ) {
    return false
  }
  const { typedBy } = message
  if (typedBy?.by === 'host') {
    return true
  }
  if (typedBy?.by === 'device') {
    return typedBy.own !== false
  }
  // This computer's voice service sends over the local socket, which stamps it as an agent: what it
  // marks as spoken is the owner's (as `structured-agent-session-ride-along.ts` reads it).
  return typedBy?.by === 'agent' && !typedBy.deviceId && message.spoken !== undefined
}

/** True only while a turn runs whose every message is the owner's. */
export function ownersTurn(
  items: readonly AgentJournalRenderItem[],
  submissions: readonly AgentJournalSubmission[]
): boolean {
  const turn = items.findLast(isRootTurnRecord)
  if (!turn || !isRunningAgentJournalTurn(turn.body)) {
    return false
  }
  const [taken = []] = turnMessages(items, submissions, [turn])
  const [opener] = taken
  if (!opener) {
    return false
  }
  // Everything written since the turn's opener, not only what is already placed in the turn: a
  // message just steered in has reached the agent before the journal says which turn took it. A
  // message still queued is no journal item yet.
  return items
    .slice(items.indexOf(opener))
    .filter(isRootUserMessage)
    .every(({ body }) => body.kind === 'message' && isOwnersMessage(body))
}

/** False when the chat cannot be read. */
export async function isOwnersTurn(
  runtime: OrcaRuntimeService,
  sessionId: string
): Promise<boolean> {
  try {
    const host = await requireStructuredHost(runtime)
    const reads = await host.journalReads(sessionId)
    const { snapshot } = await reads.operationWindow({ latestTurns: 2, turnShape: true })
    return ownersTurn(snapshot.items, snapshot.submissions)
  } catch (error) {
    console.warn('[assistant] could not read who started this turn', error)
    return false
  }
}
