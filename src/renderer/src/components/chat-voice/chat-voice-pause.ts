// What the service says about Paused and about "cut the call" (item 352). The service owns both: the page only shows them.
import { playChatVoiceHangupTone } from './chat-voice-tone'

/**
 * Takes the pause state from a message of the service (its own `paused` message, or the panel) and carries out "cut the call":
 * a short tone and no word, then the same hang-up as the End call button. Nothing starts a call again.
 * Returns true when the message was the hang-up and needs nothing more.
 */
export function handleCallMessage(
  data: Record<string, unknown>,
  setPaused: (state: { paused: boolean }) => void,
  end: () => void
): boolean {
  if ((data.type === 'paused' || data.type === 'panel') && typeof data.paused === 'boolean') {
    setPaused({ paused: data.paused })
  }
  if (data.type !== 'hangup') {
    return false
  }
  playChatVoiceHangupTone()
  end()
  return true
}
