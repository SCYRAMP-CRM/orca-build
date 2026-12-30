// When each of the tree's workers last showed a sign of life: its Dispatch's heartbeat.
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'

/** The heartbeat of each running worker's Dispatch, as epoch ms; missing where it cannot be read. */
export function workerActivity(
  runtime: OrcaRuntimeService,
  workers: readonly { dispatchId: string }[]
): Map<string, number> {
  const seen = new Map<string, number>()
  try {
    const db = runtime.getOrchestrationDb()
    for (const worker of workers) {
      const beat = db.getDispatchContextById(worker.dispatchId)?.last_heartbeat_at
      const at = beat
        ? Date.parse(`${beat.replace(' ', 'T')}${/[zZ]|[+-]\d\d:?\d\d$/.test(beat) ? '' : 'Z'}`)
        : Number.NaN
      if (Number.isFinite(at)) {
        seen.set(worker.dispatchId, at)
      }
    }
  } catch {
    // Without it, a worker is judged by its progress line and start alone.
  }
  return seen
}
