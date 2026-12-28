// What the service says about Paused and about "cut the call" (item 352). The service owns both: the page only shows them.
import { followMode, followTurn } from './chat-voice-button-mode'
import { playChatVoiceHangupTone } from './chat-voice-tone'

/**
 * Takes the pause state from a message of the service (its own `paused` message, or the panel) and carries out "cut the call":
 * a short tone and no word, then the same hang-up as the End call button. Nothing starts a call again.
 * The call mode (Normal, Listen and Done) comes the same way, in its own `mode` message or in the panel: the service's word is followed.
 * A `turn` message (a turn opened or closed, by a press or by voice) is followed the same way.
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
  if (data.type === 'mode' || data.type === 'panel') {
    followMode(data.mode)
  }
  if (data.type === 'turn') {
    followTurn(data)
  }
  if (data.type !== 'hangup') {
    return false
  }
  playChatVoiceHangupTone()
  end()
  return true
}
