// What the watchdog keeps on disk: whether Orca is wanted running, what happened, and the logs of
// runs that ended badly. Plain files, so a stop or a recovery is still known after a PC restart.

import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, join } from 'node:path'

export type WatchdogWanted = {
  wanted: 'running' | 'stopped'
  reason: string
  at: number
}

/** Asked once, by a chat's script or by a button: taking the file away is the answer. */
export type WatchdogRequest = {
  kind: 'start' | 'stop' | 'restart' | 'update'
  at: number
  update?: WatchdogUpdateAsk
}

/** What the updater was asked to do, so it is run the same way from outside. */
export type WatchdogUpdateAsk = {
  action: 'publish' | 'rollback'
  commit?: string
  mode?: 'web-only' | 'backend'
  preserveDaemon?: boolean
  /** The chat that asked, told there if the update fails. */
  session?: string
}

/** An update a chat asked for that did not go through; the server says so in that chat. */
export type WatchdogUpdateFailure = { session: string; action: 'publish' | 'rollback'; at: number }

/** An ask nobody took in this long was given up by its asker. */
const REQUEST_STALE_MS = 5 * 60_000
const REQUEST_FILE = 'request.json'
const UPDATE_FAILURE_FILE = 'update-failed.json'
const REQUEST_KINDS = ['start', 'stop', 'restart', 'update']

export type WatchdogEvent = {
  at: string
  event:
    | 'watchdog-started'
    | 'started'
    | 'start-failed'
    | 'stopped'
    | 'ended'
    | 'silent'
    | 'recovered'
    | 'waiting'
    | 'side-service'
    | 'leftovers'
    | 'told-owner'
    | 'asked'
  cause?: string
  detail?: string
  pid?: number
  exitCode?: number | null
  facts?: Record<string, number | string | null>
}

export const WATCHDOG_EVENT_FILE = 'events.jsonl'
/** Oldest first. */
export const WATCHDOG_EVENT_FILES = ['events.1.jsonl', WATCHDOG_EVENT_FILE]
const EVENT_FILE_MAX_BYTES = 1024 * 1024
export const KEPT_LOG_COUNT = 20
export const KEPT_LOG_BYTES = 200 * 1024 * 1024

/** Beside the profile it serves; null where no profile folder is named. */
export function watchdogDataDirFromEnv(env: NodeJS.ProcessEnv): string | null {
  const userData = env.ORCA_USER_DATA ?? env.ORCA_USER_DATA_PATH
  return userData ? join(userData, 'watchdog') : null
}

function writeAtomic(path: string, text: string): void {
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, text, { mode: 0o600 })
  renameSync(temporary, path)
}

export function readWanted(dataDir: string): WatchdogWanted | null {
  try {
    const value: unknown = JSON.parse(readFileSync(join(dataDir, 'wanted.json'), 'utf8'))
    if (
      typeof value === 'object' &&
      value !== null &&
      'wanted' in value &&
      (value.wanted === 'running' || value.wanted === 'stopped') &&
      'at' in value &&
      typeof value.at === 'number'
    ) {
      const reason = 'reason' in value && typeof value.reason === 'string' ? value.reason : ''
      return { wanted: value.wanted, reason, at: value.at }
    }
  } catch {}
  return null
}

export function writeWanted(dataDir: string, wanted: WatchdogWanted): void {
  mkdirSync(dataDir, { recursive: true })
  writeAtomic(join(dataDir, 'wanted.json'), JSON.stringify(wanted))
}

export function writeWatchdogRequest(dataDir: string, request: WatchdogRequest): void {
  mkdirSync(dataDir, { recursive: true })
  writeAtomic(join(dataDir, REQUEST_FILE), JSON.stringify(request))
}

export function isWatchdogRequestWaiting(dataDir: string): boolean {
  return existsSync(join(dataDir, REQUEST_FILE))
}

export function withdrawWatchdogRequest(dataDir: string): void {
  try {
    rmSync(join(dataDir, REQUEST_FILE), { force: true })
  } catch {}
}

export function takeWatchdogRequest(dataDir: string, now: number): WatchdogRequest | null {
  let request: WatchdogRequest
  try {
    request = JSON.parse(readFileSync(join(dataDir, REQUEST_FILE), 'utf8'))
  } catch {
    return null
  }
  withdrawWatchdogRequest(dataDir)
  return REQUEST_KINDS.includes(request?.kind) && now - request.at < REQUEST_STALE_MS
    ? request
    : null
}

export function updateFailurePath(dataDir: string): string {
  return join(dataDir, UPDATE_FAILURE_FILE)
}

export function writeUpdateFailure(dataDir: string, failure: WatchdogUpdateFailure): void {
  mkdirSync(dataDir, { recursive: true })
  writeAtomic(updateFailurePath(dataDir), JSON.stringify(failure))
}

/** Appends only; a restart never overwrites it. A full disk loses the line, not the watchdog. */
export function appendWatchdogEvent(dataDir: string, event: WatchdogEvent): void {
  try {
    mkdirSync(dataDir, { recursive: true })
    const path = join(dataDir, WATCHDOG_EVENT_FILE)
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > EVENT_FILE_MAX_BYTES) {
      renameSync(path, join(dataDir, 'events.1.jsonl'))
    }
    appendFileSync(path, `${JSON.stringify(event)}\n`)
  } catch {}
}

/** Copies the logs of a run that ended badly before the next start can overwrite them. */
export function keepRunLogs(
  keptDir: string,
  logPaths: readonly string[],
  stamp: string,
  limits: { count: number; bytes: number } = { count: KEPT_LOG_COUNT, bytes: KEPT_LOG_BYTES }
): string[] {
  const kept: string[] = []
  try {
    mkdirSync(keptDir, { recursive: true })
  } catch {
    return kept
  }
  for (const path of logPaths) {
    const target = join(keptDir, `${stamp}-${basename(path)}`)
    try {
      if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > 0) {
        copyFileSync(path, target)
        kept.push(target)
      }
    } catch {}
  }
  pruneKeptLogs(keptDir, limits)
  return kept
}

function pruneKeptLogs(keptDir: string, limits: { count: number; bytes: number }): void {
  try {
    // Names start with the time of the run's end, so name order is age order.
    const names = readdirSync(keptDir).toSorted().toReversed()
    let bytes = 0
    for (const [index, name] of names.entries()) {
      const path = join(keptDir, name)
      bytes += statSync(path, { throwIfNoEntry: false })?.size ?? 0
      // The newest log stays even when it alone is over the size.
      if (index >= limits.count || (index > 0 && bytes > limits.bytes)) {
        rmSync(path, { force: true })
      }
    }
  } catch {}
}
