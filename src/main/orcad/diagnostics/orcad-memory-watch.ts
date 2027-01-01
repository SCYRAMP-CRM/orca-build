// Leaves evidence for the next memory shortage and warns before it ends the server. The file holds
// sizes and counts only: no contents, names or paths.

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import process from 'node:process'
import { getHeapStatistics } from 'node:v8'
import { createBoundedLogFileWriter } from '../../observability/bounded-log-file-writer'
import { getLogsDirectory } from '../../observability/logs-directory'
import { takeProfileStateWriteStats } from '../../persistence/profile-state/writer/profile-state-write-stats'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { OwnerNotice } from '../../runtime/push/notifications/runtime-mobile-notification-controller'
import { watchWindowsCommit, type CommitReading } from './windows-commit-counters'

export type CommitLevel = 'ok' | 'short' | 'critical'

const GB = 1024 ** 3
const MB = 1024 ** 2
const LINE_EVERY_MS = 60_000
const WARN_AGAIN_AFTER_MS = 10 * 60_000
/** A figure older than this is left out, not repeated as if it were current. */
const STALE_READING_MS = 45_000
/** Two files of this size hold several days of one line a minute. */
const MAX_FILE_BYTES = MB

const RANK: Record<CommitLevel, number> = { ok: 0, short: 1, critical: 2 }

/** Free commit under which each level starts: capped in bytes for big PCs, in share for small ones. */
function floors(limitBytes: number): { short: number; critical: number } {
  return {
    short: Math.min(8 * GB, limitBytes * 0.15),
    critical: Math.min(3 * GB, limitBytes * 0.05)
  }
}

/** A level ends only a quarter above where it starts, so a reading on the line cannot flap. */
export function commitLevel(reading: CommitReading, previous: CommitLevel): CommitLevel {
  const free = reading.limitBytes - reading.committedBytes
  const floor = floors(reading.limitBytes)
  const slack = (level: CommitLevel): number => (RANK[previous] >= RANK[level] ? 1.25 : 1)
  if (free < floor.critical * slack('critical')) {
    return 'critical'
  }
  return free < floor.short * slack('short') ? 'short' : 'ok'
}

function shortageNotice(level: CommitLevel, reading: CommitReading): OwnerNotice {
  const free = Math.max(0, (reading.limitBytes - reading.committedBytes) / GB).toFixed(1)
  return {
    id: `memory-${level}`,
    title: level === 'critical' ? 'This PC is almost out of memory' : 'This PC is low on memory',
    body: `Windows can give out only ${free} GB more. Orca may close. Stop builds, tests or terminals you do not need.`
  }
}

export function startOrcadMemoryWatch(options: {
  notify: (notice: OwnerNotice) => void
  directory?: string
  platform?: NodeJS.Platform
  watchCommit?: (onReading: (reading: CommitReading) => void) => () => void
}): () => void {
  const directory = options.directory ?? getLogsDirectory()
  // Lines are dropped until the folder exists; the warning still works.
  void mkdir(directory, { recursive: true }).catch(() => {})
  const file = createBoundedLogFileWriter({
    filePath: join(directory, 'orcad-memory.ndjson'),
    maxBytes: MAX_FILE_BYTES,
    maxFiles: 2,
    batchWindowMs: 1_000,
    formatDroppedLine: (dropped) => `{"droppedLines":${dropped}}\n`
  })
  let latest: CommitReading | null = null
  let latestAt = 0
  let level: CommitLevel = 'ok'
  const warnedAt = new Map<CommitLevel, number>()

  let lineAt = Date.now()
  const writeLine = (): void => {
    lineAt = Date.now()
    const memory = process.memoryUsage()
    const heap = getHeapStatistics()
    const writes = takeProfileStateWriteStats()
    const mb = (bytes: number): number => Math.round(bytes / MB)
    const current = latest && Date.now() - latestAt < STALE_READING_MS ? latest : null
    file.write(
      `${JSON.stringify({
        t: new Date().toISOString(),
        level,
        commitUsedMB: current && mb(current.committedBytes),
        commitLimitMB: current && mb(current.limitBytes),
        privateMB: current?.privateBytes ? mb(current.privateBytes) : null,
        rssMB: mb(memory.rss),
        heapUsedMB: mb(heap.used_heap_size),
        heapTotalMB: mb(heap.total_heap_size),
        heapLimitMB: mb(heap.heap_size_limit),
        externalMB: mb(memory.external),
        profileWrites: writes.writes,
        profileWriteKB: Math.round(writes.chars / 1024),
        profileWriteMaxKB: Math.round(writes.maxChars / 1024),
        profileWriteFailures: writes.failures
      })}\n`
    )
    // The next allocation may end the process; get this line to disk first.
    if (level !== 'ok') {
      file.flushSync()
    }
  }

  const onReading = (reading: CommitReading): void => {
    const first = latest === null
    latest = reading
    latestAt = Date.now()
    const next = commitLevel(reading, level)
    const previous = level
    level = next
    // The readings arrive every few seconds: they are the clock of the minute's line too.
    if (first || next !== previous || Date.now() - lineAt >= LINE_EVERY_MS) {
      writeLine()
    }
    if (RANK[next] <= RANK[previous]) {
      return
    }
    const now = Date.now()
    if (now - (warnedAt.get(next) ?? -Infinity) < WARN_AGAIN_AFTER_MS) {
      return
    }
    warnedAt.set(next, now)
    const notice = shortageNotice(next, reading)
    console.warn(`[memory] ${notice.title}. ${notice.body}`)
    try {
      options.notify(notice)
    } catch (error) {
      console.warn('[memory] Could not send the low-memory warning:', error)
    }
  }

  const stopCommit =
    (options.platform ?? process.platform) === 'win32'
      ? (options.watchCommit ?? watchWindowsCommit)(onReading)
      : () => {}
  return () => {
    stopCommit()
    file.close()
  }
}

/** The server's watch: the warning goes to the owner's phones, under the notifications switch. */
export function watchOrcadMemory(
  runtime: Pick<OrcaRuntimeService, 'dispatchOwnerNotice' | 'requireStore'>
): () => void {
  return startOrcadMemoryWatch({
    notify: (notice) =>
      runtime.dispatchOwnerNotice(notice, runtime.requireStore().getSettings().notifications)
  })
}
