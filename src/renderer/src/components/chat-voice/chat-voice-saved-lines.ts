// The lines of a call the Orca server keeps with the chat (chatVoiceLines.read) and the browser's own copy, as one list (item 357 F).
import type { ChatVoiceTurn } from './chat-voice-memory'

export const SAVED_LINES_CAPABILITY = 'chat-voice-lines.v1'
const TURNS_PER_CHAT = 200

/** Whether a host's capability list says it keeps the lines of a call; a client without it keeps only its own copy. */
export const hostKeepsCallLines = (capabilities: unknown): boolean =>
  Array.isArray(capabilities) && capabilities.includes(SAVED_LINES_CAPABILITY)

/**
 * The server's lines win where both hold the same entry (same `at` and `who`: a newer version replaces an older); the browser's copy
 * stays for entries the server lacks (a call from before the server kept them). Oldest first, the last TURNS_PER_CHAT.
 */
export function mergeSavedLines(
  kept: readonly ChatVoiceTurn[],
  saved: readonly ChatVoiceTurn[]
): ChatVoiceTurn[] {
  if (saved.length === 0) {
    return [...kept]
  }
  const byKey = new Map<string, ChatVoiceTurn>()
  for (const turn of kept) {
    byKey.set(`${turn.at} ${turn.who}`, turn)
  }
  for (const turn of saved) {
    byKey.set(`${turn.at} ${turn.who}`, turn)
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at).slice(-TURNS_PER_CHAT)
}
