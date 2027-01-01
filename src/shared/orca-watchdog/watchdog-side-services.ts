// The services beside the server (web filter, update service), each started again on its own.

import type { WatchdogSideService } from './watchdog-host'
import { restartPauseMs, type WatchdogTiming } from './watchdog-policy'
import type { WatchdogEvent } from './watchdog-state-files'

export function createSideServiceCheck(deps: {
  services: readonly WatchdogSideService[]
  timing: WatchdogTiming
  log: (event: Omit<WatchdogEvent, 'at'>) => void
}): (now: number) => Promise<void> {
  const next = new Map<string, { at: number; failures: number }>()
  return async (now) => {
    for (const side of deps.services) {
      if (await side.up()) {
        next.delete(side.name)
        continue
      }
      const last = next.get(side.name)
      if (last && now < last.at) {
        continue
      }
      const failures = (last?.failures ?? 0) + 1
      next.set(side.name, { at: now + restartPauseMs(deps.timing, failures), failures })
      const result = await side.start()
      deps.log({
        event: 'side-service',
        cause: `${side.name} was not listening`,
        detail: result.detail
      })
    }
  }
}
