// The watchdog's decisions, the same on every system. Times are generous on purpose: ending a
// healthy server in the middle of work costs more than a slow recovery.

export type WatchdogTiming = {
  tickMs: number
  probeTimeoutMs: number
  /** A start or a restore may take this long before silence counts. */
  startAllowanceMs: number
  /** A server that answered before is silent only after this long without one answer. */
  silentForMs: number
  /** Silent but still using processor time: wait up to here. */
  silentWhileBusyForMs: number
  /** Healthy this long and the pauses start again from the shortest. */
  healthyAfterMs: number
  restartPausesMs: readonly number[]
  minFreeCommitMb: number
  /** Failures in a row before the owner is told. */
  tellOwnerAfter: number
}

export const WATCHDOG_TIMING: WatchdogTiming = {
  tickMs: 20_000,
  probeTimeoutMs: 15_000,
  startAllowanceMs: 10 * 60_000,
  silentForMs: 5 * 60_000,
  silentWhileBusyForMs: 15 * 60_000,
  healthyAfterMs: 10 * 60_000,
  restartPausesMs: [5_000, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000, 900_000],
  minFreeCommitMb: 4096,
  tellOwnerAfter: 3
}

/** Grows with each failure in a row and stays at the last pause: the watchdog never gives up. */
export function restartPauseMs(timing: WatchdogTiming, failuresInARow: number): number {
  const pauses = timing.restartPausesMs
  return pauses[Math.min(Math.max(failuresInARow, 1), pauses.length) - 1] ?? 0
}

export type SilenceEvidence = {
  now: number
  /** First unanswered request of this silence. */
  silentSince: number
  startedAt: number
  everAnswered: boolean
  /** Processor seconds used since the last look; null when they could not be read. */
  cpuSecondsSinceLastLook: number | null
}

export type SilenceVerdict = 'still-starting' | 'wait' | 'busy' | 'hung'

/** A tick's worth of work: an idle server with timers uses far less than this. */
const BUSY_CPU_SECONDS = 2

export function judgeSilence(timing: WatchdogTiming, evidence: SilenceEvidence): SilenceVerdict {
  const silentFor = evidence.now - evidence.silentSince
  if (!evidence.everAnswered && evidence.now - evidence.startedAt < timing.startAllowanceMs) {
    return 'still-starting'
  }
  if (silentFor < timing.silentForMs) {
    return 'wait'
  }
  const busy = (evidence.cpuSecondsSinceLastLook ?? 0) >= BUSY_CPU_SECONDS
  return busy && silentFor < timing.silentWhileBusyForMs ? 'busy' : 'hung'
}

/** The machine slept or the watchdog itself was starved: silence seen across that gap proves nothing. */
export function isTickGap(timing: WatchdogTiming, sinceLastTickMs: number): boolean {
  return sinceLastTickMs < 0 || sinceLastTickMs > timing.tickMs * 3 + timing.probeTimeoutMs
}

const MEMORY_UNKNOWN_WAITS = 3

/** Why not to start now, if the PC has no room for a server. */
export function memoryShortage(
  timing: WatchdogTiming,
  freeCommitMb: number | null,
  waits: number
): string | null {
  if (freeCommitMb === null) {
    // A reading that never comes must not keep Orca off for good.
    return waits < MEMORY_UNKNOWN_WAITS ? 'free memory could not be read' : null
  }
  return freeCommitMb < timing.minFreeCommitMb ? 'not enough free memory' : null
}

/** Sorts by time and is a legal file name. */
export function stampOf(at: number): string {
  return new Date(at).toISOString().replace(/[:.]/g, '-')
}
