// What the service says it holds now against what this device kept (item 358). The service replaces a first half with one joined
// line and tells a sent line the chat's message id afterwards; the page's kept lines follow, without ever losing the panel's own list.
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useShowCallStore } from './chat-voice-in-chat-store'

/** How many of its newest lines the service puts in a report; fewer means the report holds all it has. */
export const REPORTED_LINES = 30

const sameTurn = (a: ChatVoiceTurn, b: ChatVoiceTurn): boolean => a.at === b.at && a.who === b.who
const nameOf = (turn: ChatVoiceTurn): string => `${turn.at} ${turn.who}`

/** The lines each chat's reports have held so far: only a line that was held and is not any more was replaced by the service. */
const held = new Map<string, Set<string>>()

export const forgetHeldLines = (): void => held.clear()

/**
 * Marks kept lines the service held and no longer does (`gone`) and passes on a sent line's message id.
 * A report of fewer than 30 lines holds everything the service has; a full one only its newest, so older lines are not judged.
 * A line is marked, not removed, so the panel's own list reads exactly as it did before. Only with the call shown in the chat:
 * shown separately, the lines of different chats are all filed under the chat the call began in, so a report cannot be compared.
 * Returns the same array when nothing changed.
 */
export function reconcileKeptTurns(
  chatKey: string,
  known: ChatVoiceTurn[],
  reported: readonly ChatVoiceTurn[],
  recordTimes: ReadonlySet<number>
): ChatVoiceTurn[] {
  if (reported.length === 0) {
    return known
  }
  const before = held.get(chatKey) ?? new Set<string>()
  const judge = useShowCallStore.getState().mode === 'chat'
  const windowStart =
    reported.length < REPORTED_LINES ? -Infinity : Math.min(...reported.map((line) => line.at))
  let changed = false
  const next = known.map((turn) => {
    // The answers to requests are kept as notes of their own, and the end of a call is this page's own line.
    if (turn.ended !== undefined || (turn.who === 'note' && recordTimes.has(turn.at))) {
      return turn
    }
    const now = reported.find((line) => sameTurn(line, turn))
    if (now) {
      const messageId = now.messageId ?? turn.messageId
      if (turn.gone || messageId !== turn.messageId) {
        changed = true
        const { gone: _gone, ...rest } = turn
        return messageId ? { ...rest, messageId } : rest
      }
      return turn
    }
    if (judge && before.has(nameOf(turn)) && turn.at >= windowStart && !turn.gone) {
      changed = true
      return { ...turn, gone: true }
    }
    return turn
  })
  held.set(chatKey, new Set(reported.map(nameOf)))
  return changed ? next : known
}
