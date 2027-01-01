// What differs between systems: how this machine says whether Orca runs, and how it is started and
// stopped. The watchdog's behaviour is the same over any of these.

/** The server as the launcher's own record names it. */
import type { WatchdogUpdateAsk } from './watchdog-state-files'

export type WatchdogServerRecord = { pid: number; startedAtMs: number }

export type WatchdogActionResult = { ok: boolean; detail: string }

export type WatchdogSideService = {
  name: string
  up: () => Promise<boolean>
  start: () => Promise<WatchdogActionResult>
}

export type WatchdogHost = {
  readRecord: () => WatchdogServerRecord | null
  /** False when the recorded process is gone, or its id now belongs to another process. */
  isAlive: (record: WatchdogServerRecord) => Promise<boolean>
  /** One small request to the server; false when it got no answer in time. */
  probe: (timeoutMs: number) => Promise<boolean>
  cpuSeconds: (pid: number) => Promise<number | null>
  /** An update holds its lock: the updater replaces the server and the watchdog keeps still. */
  updateHeld: () => boolean
  bootedAtMs: () => number
  start: () => Promise<WatchdogActionResult>
  /** Ends only the recorded process (and what the launcher ends with it). */
  /** Starts the updater apart and does not wait for it; while another one runs, only notes that. */
  runUpdate: (update: WatchdogUpdateAsk, busy: boolean) => Promise<WatchdogActionResult>
  stopServer: (record: WatchdogServerRecord) => Promise<WatchdogActionResult>
  sideServices: readonly WatchdogSideService[]
  freeCommitMb: () => Promise<number | null>
  hangFacts: (record: WatchdogServerRecord) => Promise<Record<string, number | string | null>>
  /** Ends programs the dead server's jobs left behind; answers with what it ended. */
  endLeftovers: () => Promise<string[]>
  exitCode: (pid: number) => number | null
  keepLogs: (stamp: string) => string[]
  tellOwner: (message: string) => void
}
