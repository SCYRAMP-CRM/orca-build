// What the page tells the service about the chat the talk is in: its state, and what the screen needs of it.
import type { ChatVoiceChat } from './chat-voice-commands'
import { chatVoiceKey } from './chat-voice-key'
import type { ChatVoiceSnapshot } from './chat-voice-snapshot'

export type ChatVoiceReport = {
  /** The model and the number of requests waiting, when they changed. */
  patch: { model: string; waiting: number } | null
  message: ChatVoiceSnapshot
}

/** Null when the report is another chat's: only the chat the talk is in reports to the service. */
export function reportOf(
  snapshot: ChatVoiceSnapshot,
  now: {
    chat: ChatVoiceChat | null
    model: string
    waiting: number
    echoCancellation: boolean | null
  }
): ChatVoiceReport | null {
  if (snapshot.key && now.chat && snapshot.key !== chatVoiceKey(now.chat)) {
    return null
  }
  const waiting = snapshot.approvals.length + snapshot.questions.length
  const changed = now.model !== snapshot.model || now.waiting !== waiting
  return {
    patch: changed ? { model: snapshot.model, waiting } : null,
    // Without echo cancelling the voice could hear itself say yes, so only a tap allows.
    message:
      now.echoCancellation === false
        ? { ...snapshot, approvals: snapshot.approvals.map((a) => ({ ...a, screenOnly: true })) }
        : snapshot
  }
}
