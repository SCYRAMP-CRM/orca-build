// The call's spoken lines as rows of the chat's own message list (item 358). Display only: nothing here is sent to the chat's
// Claude, written to its transcript, or added to its context. Pure, so the order and the joins can be tested.
import type { ChatVoiceTurn } from '../chat-voice-memory'

export type VoiceRow =
  | { kind: 'you' | 'note'; key: string; at: number; text: string }
  /** `summary`: the voice told the owner the result of the chat's answer just above it, so it is drawn with that answer. */
  | { kind: 'voice'; key: string; at: number; text: string; summary: boolean }
  | { kind: 'ended'; key: string; at: number; seconds: number }

/** The chat message a spoken request became: what the owner said, when it was worded differently. */
export type VoiceJoin = { said: string | null; at: number }

/** What happened in the chat's own list, newest last: its answers (`answer`) and the owner's messages (`user`). */
export type ChatEvent = { at: number; kind: 'answer' | 'user'; id?: string }

/** How long after a chat's answer the voice's telling of it still belongs to that answer. */
const SUMMARY_WITHIN_MS = 180_000

/** The service says this itself at the moment a request leaves; the message appearing in the chat says it already. */
const PASSING_IT_ON = /^passing it on\.?( i'll get back to you\.?)?$/i

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * `messages`: the ids of the chat's messages now in its list, with their plain text. `events`: its answers and messages in time order.
 * A spoken request that reached the chat is matched by the id the service passed on, never by comparing words. The chat's own
 * message stays and is marked; the spoken line and the sent line are not drawn. Without an id (an older service, or the chat
 * gave none) or with the message not in the list, the spoken line stays as it is and the sent line is left out: the chat's
 * own message shows what was sent.
 */
export function voiceRowsOf(
  turns: readonly ChatVoiceTurn[],
  messages: ReadonlyMap<string, string>,
  events: readonly ChatEvent[] = []
): { rows: VoiceRow[]; joined: Map<string, VoiceJoin> } {
  const live = turns.filter((turn) => !turn.gone).toSorted((a, b) => a.at - b.at)
  const hidden = new Set<ChatVoiceTurn>()
  const joined = new Map<string, VoiceJoin>()
  for (const [index, turn] of live.entries()) {
    if (turn.who !== 'sent') {
      continue
    }
    hidden.add(turn)
    const text = turn.messageId ? messages.get(turn.messageId) : undefined
    if (turn.messageId === undefined || text === undefined) {
      continue
    }
    // The request is the last thing the owner said before it left; anything the voice answered on its own earlier stays.
    const said = live.slice(0, index).findLast((other) => other.who === 'you' && !hidden.has(other))
    if (said) {
      hidden.add(said)
    }
    joined.set(turn.messageId, {
      said: said && plain(said.text) !== plain(text) ? said.text : null,
      at: turn.at * 1000
    })
  }
  const rows: VoiceRow[] = []
  // The voice speaking right after the chat's answer to a spoken request, with nothing said or sent in between, tells that answer
  // in short. A line before any such answer (the call's opening words) is plain speech.
  const summaryOf = (turn: ChatVoiceTurn): boolean => {
    const at = turn.at * 1000
    const last = events.findLast((event) => event.at <= at)
    if (last?.kind !== 'answer' || at - last.at > SUMMARY_WITHIN_MS) {
      return false
    }
    const said = live.findLast((other) => other.who === 'you' && other.at * 1000 <= at)
    const asked = events.findLast((event) => event.kind === 'user' && event.at <= last.at)
    return !(said && said.at * 1000 > last.at) && asked?.id !== undefined && joined.has(asked.id)
  }
  for (const turn of live) {
    if (hidden.has(turn) || (turn.who === 'voice' && PASSING_IT_ON.test(turn.text.trim()))) {
      continue
    }
    const key = `voice-line:${turn.at}:${turn.who}`
    if (turn.ended !== undefined) {
      rows.push({ kind: 'ended', key, at: turn.at * 1000, seconds: turn.ended })
    } else if (turn.who === 'voice') {
      rows.push({
        kind: 'voice',
        key,
        at: turn.at * 1000,
        text: turn.text,
        summary: summaryOf(turn)
      })
    } else if (turn.who === 'you' || turn.who === 'note') {
      rows.push({ kind: turn.who, key, at: turn.at * 1000, text: turn.text })
    }
  }
  return { rows, joined }
}

export const NO_TURNS: readonly ChatVoiceTurn[] = []

/** The kept lines of one chat, whichever computer it ran on. */
export function turnsOfSession(
  history: Readonly<Record<string, readonly ChatVoiceTurn[]>>,
  sessionId: string
): readonly ChatVoiceTurn[] {
  const suffix = `:${sessionId}`
  const entry = Object.entries(history).find(([key]) => key.endsWith(suffix))
  return entry ? entry[1] : NO_TURNS
}
