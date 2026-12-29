// The page's own backstop: the service limits every step of an answer, but a service that stops
// telling the page anything must not leave "Thinking" on the screen for good.
import type { ChatVoicePanelData } from './chat-voice-memory'

export const STUCK_AFTER_MS = 75_000

let timer: ReturnType<typeof setTimeout> | null = null

/** Called with every panel; `show` gets the panel as an error when "thinking" has lasted too long. */
export function watchThinking(
  panel: ChatVoicePanelData | null,
  show: (stuck: ChatVoicePanelData) => void
): void {
  if (panel?.status !== 'thinking') {
    if (timer) {
      clearTimeout(timer)
    }
    timer = null
    return
  }
  timer ??= setTimeout(() => {
    timer = null
    show({
      ...panel,
      status: 'error',
      error: {
        code: 'stuck',
        say: 'No answer is coming from the voice. End the call and start again if this stays.',
        next: 'needs_you',
        retry: true
      }
    })
  }, STUCK_AFTER_MS)
}
