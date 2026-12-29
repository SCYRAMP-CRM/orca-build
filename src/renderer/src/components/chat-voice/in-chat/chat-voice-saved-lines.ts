// The lines of a call the Orca server keeps with the chat (chatVoiceLines.read) and this browser's own copy, as one list (item 357 F).
import type { ChatVoiceTurn } from '../chat-voice-memory'

export const SAVED_LINES_CAPABILITY = 'chat-voice-lines.v1'
const TURNS_PER_CHAT = 200
const NONE: readonly ChatVoiceTurn[] = []

/**
 * The server's lines win where both hold the same entry (same `at` and `who`: a newer version replaces an older); the browser's copy
 * stays for entries the server lacks (a call from before the server kept them), and a local messageId stays when the server copy has
 * none. Oldest first, the last TURNS_PER_CHAT. With nothing saved, `kept` itself comes back, so a list holds its identity.
 */
export function mergeSavedLines(
  kept: readonly ChatVoiceTurn[],
  saved: readonly ChatVoiceTurn[]
): readonly ChatVoiceTurn[] {
  if (saved.length === 0) {
    return kept
  }
  const byKey = new Map<string, ChatVoiceTurn>()
  for (const turn of kept) {
    byKey.set(`${turn.at} ${turn.who}`, turn)
  }
  for (const turn of saved) {
    const key = `${turn.at} ${turn.who}`
    const local = byKey.get(key)
    byKey.set(
      key,
      local?.messageId && !turn.messageId ? { ...turn, messageId: local.messageId } : turn
    )
  }
  return [...byKey.values()].sort((a, b) => a.at - b.at).slice(-TURNS_PER_CHAT)
}

/** What a host answered, as lines: anything that is not a line is left out. */
export function savedLinesOf(answer: unknown): readonly ChatVoiceTurn[] {
  const lines = (answer as { lines?: unknown } | null)?.lines
  if (!Array.isArray(lines)) {
    return NONE
  }
  return lines.filter(
    (line): line is ChatVoiceTurn =>
      !!line &&
      typeof line.text === 'string' &&
      typeof line.at === 'number' &&
      (line.who === 'you' || line.who === 'voice' || line.who === 'sent' || line.who === 'note')
  )
}
