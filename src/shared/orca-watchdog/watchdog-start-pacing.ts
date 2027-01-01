// When Orca may be started again: pauses that grow with each failure in a row, and no start into a
// memory shortage. A wait here is always also a time to sleep, never longer than one tick.

import type { WatchdogHost } from './watchdog-host'
import { memoryShortage, restartPauseMs, type WatchdogTiming } from './watchdog-policy'
import type { WatchdogEvent } from './watchdog-state-files'

export class WatchdogStartPacing {
  failuresInARow = 0
  private nextStartAt = 0
  private memoryWaits = 0

  constructor(
    private readonly deps: {
      host: WatchdogHost
      timing: WatchdogTiming
      log: (event: Omit<WatchdogEvent, 'at'>) => void
    }
  ) {}

  sleepMs(now: number): number {
    return Math.min(this.deps.timing.tickMs, this.nextStartAt - now)
  }

  mustWait(now: number): boolean {
    return now < this.nextStartAt
  }

  /** Someone asked, or the PC restarted: no pause. */
  startFrom(at = 0): void {
    this.nextStartAt = at
  }

  failed(now: number): void {
    this.failuresInARow += 1
    this.nextStartAt = now + restartPauseMs(this.deps.timing, this.failuresInARow)
  }

  healthy(): void {
    this.failuresInARow = 0
    this.memoryWaits = 0
  }

  reset(): void {
    this.failuresInARow = 0
    this.nextStartAt = 0
  }

  /** True, and a pause begun, when the PC has no room for a server. */
  async shortOfMemory(now: number): Promise<boolean> {
    const { host, timing, log } = this.deps
    const free = await host.freeCommitMb()
    const shortage = memoryShortage(timing, free, this.memoryWaits)
    if (!shortage) {
      this.memoryWaits = 0
      return false
    }
    this.memoryWaits += 1
    this.nextStartAt = now + restartPauseMs(timing, this.memoryWaits)
    log({
      event: 'waiting',
      cause: shortage,
      facts: { freeCommitMb: free, neededMb: timing.minFreeCommitMb }
    })
    return true
  }
}
