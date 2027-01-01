import type { WatchdogHost } from './watchdog-host'
import type { WatchdogEvent } from './watchdog-state-files'

type Log = (event: Omit<WatchdogEvent, 'at'>) => void

/** A job's program that outlived its server must be gone before the job goes on. */
export async function endLeftovers(host: WatchdogHost, log: Log): Promise<void> {
  const ended = await host.endLeftovers().catch(() => [])
  if (ended.length > 0) {
    log({ event: 'leftovers', detail: ended.join(', ') })
  }
}

export function tellOwnerOfFailedStarts(host: WatchdogHost, log: Log, failures: number): void {
  const message = `Orca has failed to start ${failures} times. It keeps trying.`
  host.tellOwner(message)
  log({ event: 'told-owner', detail: message })
}
