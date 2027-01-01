// What the serving server reads of the watchdog's files, without ever holding up its thread.

import { readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  updateFailurePath,
  WATCHDOG_EVENT_FILE,
  WATCHDOG_EVENT_FILES,
  type WatchdogEvent,
  type WatchdogUpdateFailure
} from './watchdog-state-files'

export async function readUpdateFailure(dataDir: string): Promise<WatchdogUpdateFailure | null> {
  try {
    const value: Partial<WatchdogUpdateFailure> | null = JSON.parse(
      await readFile(updateFailurePath(dataDir), 'utf8')
    )
    return typeof value?.session === 'string' && typeof value.at === 'number'
      ? { session: value.session, at: value.at, action: value.action ?? 'publish' }
      : null
  } catch {
    return null
  }
}

export async function clearUpdateFailure(dataDir: string): Promise<void> {
  try {
    await rm(updateFailurePath(dataDir), { force: true })
  } catch {}
}

export async function readWatchdogEvents(dataDir: string): Promise<WatchdogEvent[]> {
  const files = await Promise.all(
    WATCHDOG_EVENT_FILES.map(async (name) => {
      try {
        return (await readFile(join(dataDir, name), 'utf8')).split('\n')
      } catch {
        return []
      }
    })
  )
  return files.flat().flatMap((line) => parseEvent(line))
}

function parseEvent(line: string): WatchdogEvent[] {
  try {
    const value: WatchdogEvent | null = JSON.parse(line)
    return value && typeof value.at === 'string' && typeof value.event === 'string' ? [value] : []
  } catch {
    return []
  }
}

let lastRead: { key: string; value: { at: string; cause: string } | null } | null = null

/** The last time Orca was brought back without being asked. Read again only when the log grew. */
export async function lastWatchdogRecovery(
  dataDir: string
): Promise<{ at: string; cause: string } | null> {
  const size = await stat(join(dataDir, WATCHDOG_EVENT_FILE)).then(
    (stats) => stats.size,
    () => undefined
  )
  if (size === undefined) {
    return null
  }
  const key = `${dataDir}:${size}`
  if (lastRead?.key === key) {
    return lastRead.value
  }
  const event = (await readWatchdogEvents(dataDir)).findLast(
    (entry) => entry.event === 'recovered' && entry.cause !== 'restart asked'
  )
  const value = event ? { at: event.at, cause: event.cause ?? '' } : null
  lastRead = { key, value }
  return value
}
