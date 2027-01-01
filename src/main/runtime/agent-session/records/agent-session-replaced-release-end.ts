// An updater ends the server it replaces without asking it, so that run records no ending and reads
// as a crash. A release switched after the run started is what says it was an update.

import { lstat, readdir, readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { writeFileDurable, durableWriteTempPath } from '../../../filesystem/durable-file-write'
import { watchdogDataDirFromEnv } from '../../../../shared/orca-watchdog/watchdog-state-files'
import { readWatchdogEvents } from '../../../../shared/orca-watchdog/watchdog-state-reads'

const RUNTIMES_DIRECTORY = 'agent-session-runtimes'

type RunRecord = { runtime: string; startedAt: number; end?: unknown }

/** When the link to the running release was last switched; null where releases are not linked. */
export async function releaseSwitchedAtMs(serverScript: string): Promise<number | null> {
  let directory = dirname(serverScript)
  for (let parent = dirname(directory); parent !== directory; parent = dirname(directory)) {
    const link =
      basename(directory) === 'build-current'
        ? directory
        : basename(directory) === 'build-releases'
          ? join(parent, 'build-current')
          : null
    if (link) {
      const stats = await lstat(link).catch(() => null)
      // A renamed link can inherit the old creation time; the rename itself moves the change time.
      return stats?.isSymbolicLink() ? Math.max(stats.birthtimeMs, stats.ctimeMs) : null
    }
    directory = parent
  }
  return null
}

/** A run the watchdog saw die badly stays a crash, whatever was installed afterwards. */
export async function diedBadlySince(watchdogDataDir: string, sinceMs: number): Promise<boolean> {
  return (await readWatchdogEvents(watchdogDataDir)).some(
    (event) =>
      (event.event === 'ended' || event.event === 'silent') &&
      event.cause !== 'the PC restarted' &&
      Date.parse(event.at) > sinceMs
  )
}

async function newestRun(directory: string): Promise<{ path: string; record: RunRecord } | null> {
  let newest: { path: string; record: RunRecord } | null = null
  for (const name of await readdir(directory)) {
    if (!name.endsWith('.json')) {
      continue
    }
    try {
      const path = join(directory, name)
      const record: RunRecord = JSON.parse(await readFile(path, 'utf8'))
      if (
        typeof record.startedAt === 'number' &&
        record.startedAt > (newest?.record.startedAt ?? 0)
      ) {
        newest = { path, record }
      }
    } catch {}
  }
  return newest
}

/** The launcher now asks the server to stop before an update, so that run records a quit. */
const QUIT_THEN_SWITCH_MS = 5 * 60_000

function canBeAnUpdatesEnd(end: unknown, switchedAt: number): boolean {
  if (!end) {
    return true
  }
  const trigger = typeof end === 'object' && 'trigger' in end ? end.trigger : undefined
  const at = typeof end === 'object' && 'at' in end ? end.at : undefined
  return trigger === 'quit' && typeof at === 'number' && switchedAt - at < QUIT_THEN_SWITCH_MS
    ? switchedAt >= at
    : false
}

/** Call before the runs' endings are read, and before this run records its own start. */
export async function markRunReplacedByUpdate(options: {
  stateDirectory: string
  releaseSwitchedAtMs: number | null
  watchdogDataDir: string | null
}): Promise<boolean> {
  const switchedAt = options.releaseSwitchedAtMs
  if (switchedAt === null) {
    return false
  }
  try {
    const run = await newestRun(join(options.stateDirectory, RUNTIMES_DIRECTORY))
    if (
      !run ||
      !canBeAnUpdatesEnd(run.record.end, switchedAt) ||
      run.record.startedAt >= switchedAt ||
      (options.watchdogDataDir &&
        (await diedBadlySince(options.watchdogDataDir, run.record.startedAt)))
    ) {
      return false
    }
    const ended = { ...run.record, end: { trigger: 'update', at: Math.trunc(switchedAt) } }
    await writeFileDurable(durableWriteTempPath(run.path), run.path, JSON.stringify(ended))
    return true
  } catch {
    // Unmarked, the run reads as a crash, which continues its chats all the same.
    return false
  }
}

/** Counts an ending the run's updater could not record. Call before the store reads the endings. */
export async function countRunReplacedByThisRelease(stateDirectory: string): Promise<void> {
  await markRunReplacedByUpdate({
    stateDirectory,
    releaseSwitchedAtMs: await releaseSwitchedAtMs(process.argv[1] ?? ''),
    watchdogDataDir: watchdogDataDirFromEnv(process.env)
  })
}
