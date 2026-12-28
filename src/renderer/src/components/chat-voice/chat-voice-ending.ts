// What the page does after the owner presses End: the service is told first ("end"), and the connection is closed when the service
// answers "end_done" (what the owner had finished has left), or after a short wait if it never does.

/** The longest the page keeps the connection open for the service's answer. */
export const CHAT_VOICE_END_GRACE_MS = 3000

// Closes the connection of the call that is ending. Only one End can be waiting; a newer one closes the older at once.
let closeEnding: (() => void) | null = null

/** Only this connection is closed late: a call started in the meantime is not touched. */
export function closeWhenAnswered(
  closing: { close(): void },
  graceMs = CHAT_VOICE_END_GRACE_MS
): void {
  closeEnding?.()
  const timer = setTimeout(() => closeEnding?.(), graceMs)
  const once = (): void => {
    clearTimeout(timer)
    if (closeEnding === once) {
      closeEnding = null
    }
    closing.close()
  }
  closeEnding = once
}

/** The service said "end_done". */
export function endingAnswered(): void {
  closeEnding?.()
}
