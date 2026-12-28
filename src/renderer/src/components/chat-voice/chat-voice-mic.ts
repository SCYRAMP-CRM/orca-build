// The two call modes, and when the microphone sends sound (item 350).
// "Which turn is open" (the Listen and Done presses, chat-voice-talk.ts) and "is the microphone closed" are two separate
// facts. Today they are tied together here and nowhere else: a later step lets the owner SAY "listen" and "done", which needs the
// microphone open between turns, and changes only `spokenBetweenTurns`.

/** Normal: the voice listens by itself. Listen and Done: every turn is opened with Listen and closed with Done. */
export type ChatVoiceMode = 'normal' | 'listen-done'

export const isChatVoiceMode = (value: unknown): value is ChatVoiceMode =>
  value === 'normal' || value === 'listen-done'

export type MicrophoneWish = {
  mode: ChatVoiceMode
  /** A Listen turn is open (from Listen to the end of its tail). */
  turnOpen: boolean
  /** Muted by the owner (Normal only: in Listen and Done the microphone is closed anyway). */
  muted: boolean
  /** Later: spoken "listen" and "done" need the microphone on between turns. */
  spokenBetweenTurns?: boolean
}

/** Whether the microphone sends sound right now. Closed, only silence leaves the device. */
export function microphoneOpen(wish: MicrophoneWish): boolean {
  if (wish.mode === 'listen-done') {
    return wish.turnOpen || wish.spokenBetweenTurns === true
  }
  return !wish.muted
}
