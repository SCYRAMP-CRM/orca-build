import type { PrimaryStateWriteOperationsContext } from './primary-state-write-context'

const FIRST_RETRY_MS = 1_000
const MAX_RETRY_MS = 60_000

/** Another process owns the profile now; writing again can never succeed. */
function isRevisionConflict(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'profile-state-revision-conflict'
  )
}

/**
 * A failed save keeps its changes marked, but nothing wrote them until some other change came along,
 * so a crash in between lost them. This writes them again, waiting longer after each failure. It uses
 * the save timer, so whatever cancels a pending save cancels the retry too.
 */
export function retryFailedProfileWrite(
  context: PrimaryStateWriteOperationsContext,
  error: unknown,
  write: () => void
): void {
  const { runtime } = context
  if (
    runtime.quitFlushStarted ||
    runtime.profileMaintenancePending ||
    runtime.writesFrozen ||
    isRevisionConflict(error)
  ) {
    return
  }
  context.failedWrites = (context.failedWrites ?? 0) + 1
  // A newer change already waits for its own save.
  if (runtime.writeTimer) {
    return
  }
  const delay = Math.min(FIRST_RETRY_MS * 2 ** (context.failedWrites - 1), MAX_RETRY_MS)
  runtime.writeTimer = setTimeout(() => {
    runtime.writeTimer = null
    runtime.firstPendingSaveAt = null
    write()
  }, delay)
}
