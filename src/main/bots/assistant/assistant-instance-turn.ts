// Whose turn is it in an instance? The hold applies in an instance only in a turn the Assistant (or
// its tree) started, never when the owner types there (step 2 of the plan). The answer is read from
// Orca's record of the message that starts or joins the turn, never from its text: who sent it is
// `from`, written by the host. Once a turn is the Assistant's it stays so until it ends.
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { isBotItemMailSource } from '../../../shared/bots/bot-item-owner'
import type { AssistantRole } from './assistant-tree'

export type TurnMessage = Pick<
  AgentJournalMessageItem,
  'from' | 'origin' | 'asker' | 'automationRun' | 'memorySource'
>

export type TurnSenderContext = {
  /** The tree role of the chat with this Orca session id. */
  roleOf: (orcaSessionId: string) => AssistantRole | null
  /** This instance has a job that is not finished. */
  hasOpenJob: () => boolean
}

/** Whether one message makes the turn the Assistant's. */
export function messageIsAssistants(
  message: TurnMessage | null | undefined,
  context: TurnSenderContext
): boolean {
  if (!message) {
    return context.hasOpenJob()
  }
  const { from } = message
  if (from === undefined) {
    // Typed by a person, or Orca's own: an automation, a connector or a restart. Not the Assistant's.
    return false
  }
  if (from.kind !== 'agent' || !Array.isArray(from.senders)) {
    return context.hasOpenJob()
  }
  const roles = from.senders.map((sender) =>
    sender.party.orcaSessionId ? context.roleOf(sender.party.orcaSessionId) : null
  )
  if (roles.includes('assistant') || roles.includes('worker')) {
    return true
  }
  // Orca's own mail about an item the instance holds (the owner's answer, a worker's report).
  if (isBotItemMailSource(from)) {
    return context.hasOpenJob()
  }
  if (from.orchestration === null) {
    return context.hasOpenJob()
  }
  return false
}

/** What the structured host calls when a message is given to an agent. */
export type AssistantTurnHook = {
  handedOver: (sessionId: string, message: TurnMessage | null | undefined) => void
  /** The turn of this chat ended. */
  ended?: (sessionId: string) => void
}

const turns = new Map<string, boolean>()
const quietChats = new Map<string, boolean>()

/** The Assistant chat took a message: a turn the owner did not start (mail from a worker or an
 *  instance) ends without the ordinary "finished" notice, and a message the owner typed makes it
 *  an ordinary turn. Read from the host's record of the message, never its text. */
export function assistantChatMessage(
  sessionId: string,
  message: TurnMessage | null | undefined
): void {
  quietChats.set(sessionId, message?.from?.kind === 'agent' && message.origin === undefined)
}

/** Whether the Assistant's turn that ended was started by mail: no "finished" notice for it. */
export function isQuietAssistantTurn(sessionId: string): boolean {
  return quietChats.get(sessionId) === true
}

/** A message was given to the agent of `sessionId`: it starts the turn or joins it. */
export function assistantTurnHandedOver(
  sessionId: string,
  message: TurnMessage | null | undefined,
  context: TurnSenderContext
): void {
  if (turns.get(sessionId) === true) {
    return
  }
  turns.set(sessionId, messageIsAssistants(message, context))
}

export function assistantTurnEnded(sessionId: string): void {
  turns.delete(sessionId)
}

export function isAssistantTurn(sessionId: string): boolean {
  return turns.get(sessionId) === true
}

/** For tests. */
export function resetAssistantTurns(): void {
  turns.clear()
  quietChats.clear()
}
