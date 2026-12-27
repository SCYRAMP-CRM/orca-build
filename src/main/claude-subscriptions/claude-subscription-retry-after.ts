// What a refusal's Retry-After header says, in ms.

/** A refusal for too many connections or failures says when to come back; never later than this. */
const LONGEST_RETRY_AFTER_MS = 5 * 60_000

/** A Retry-After header (seconds, or a date) in ms, within sensible bounds; 0 when absent or unreadable. */
export function retryAfterOf(header: string | null, now = Date.now()): number {
  if (!header) {
    return 0
  }
  const seconds = Number(header)
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, LONGEST_RETRY_AFTER_MS) : 0
}
