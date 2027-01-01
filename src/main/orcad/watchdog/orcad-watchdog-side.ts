// The server's part in the watchdog: end what an earlier run left running before jobs carry on, keep
// the record of its own jobs' programs, and set the watchdog up.

import { watch } from 'node:fs'
import { mkdir, open } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import process from 'node:process'
import {
  endLeftoverJobProcesses,
  programPathOf,
  type ProcessRow
} from '../../../shared/orca-watchdog/job-process-record'
import {
  appendWatchdogEvent,
  updateFailurePath,
  watchdogDataDirFromEnv
} from '../../../shared/orca-watchdog/watchdog-state-files'
import { readUpdateFailure } from '../../../shared/orca-watchdog/watchdog-state-reads'
import { onChatProgramStarted } from '../../agent-memory-guard/agent-memory-guard-spawn'
import {
  isWindowsProcessStartTimeAvailable,
  readWindowsProcessTableFresh
} from '../../windows/windows-process-table'
import { readOrcadProcessStartedAtMs } from '../instance-lock/orcad-process-start-time'
import { startJobProcessRecorder } from './job-process-recorder'
import { findAppFolder, planWatchdogConfig } from './watchdog-setup-plan'
import { tellUpdateFailure } from './update-failure-note'
import { setStructuredAgentSessionTeardownTrigger } from '../../runtime/agent-session/installation/structured-agent-session-runtime-teardown'
import { recordAgentSessionRuntimeEnd } from '../../runtime/agent-session/records/agent-session-runtime-end-record'
import { prepareWatchdog, refreshWatchdogSteps } from './watchdog-setup'

/** Windows only for now; elsewhere nothing is recorded and nothing is ended. */
async function processRows(): Promise<ProcessRow[]> {
  if (process.platform !== 'win32' || !isWindowsProcessStartTimeAvailable()) {
    return []
  }
  return (await readWindowsProcessTableFresh()).map((row) => ({
    pid: row.pid,
    ppid: row.ppid,
    startedAtMs: row.creationTimeMs ?? null,
    command: row.command,
    path: programPathOf(row.name, row.command)
  }))
}

/** Read before the server answers: asking also loads the process reader, once. */
let ownStartedAtMs: number | null = null

export async function endJobLeftovers(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const dataDir = watchdogDataDirFromEnv(env)
  if (!dataDir) {
    return
  }
  ownStartedAtMs = readOrcadProcessStartedAtMs(process.pid)
  try {
    const ended = await endLeftoverJobProcesses({
      dataDir,
      rows: processRows,
      end: (pid) => process.kill(pid),
      ownPids: new Set([process.pid, process.ppid])
    })
    if (ended.length > 0) {
      console.warn(`[orca-watchdog] ended programs the last run left running: ${ended.join(', ')}`)
      appendWatchdogEvent(dataDir, {
        at: new Date().toISOString(),
        event: 'leftovers',
        detail: ended.join(', ')
      })
    }
  } catch (error) {
    console.warn('[orca-watchdog] could not end leftover programs', error)
  }
}

const SAY_AGAIN_AFTER_MS = 15_000
const SAY_AT_LEAST_EVERY_MS = 5 * 60_000

let stopRecording: (() => void) | null = null
let stopTelling: (() => void) | null = null

/** The watchdog writes a file for a failed update: said when it appears, again until it could be. */
export async function watchForUpdateFailures(dataDir: string): Promise<() => void> {
  const name = basename(updateFailurePath(dataDir))
  let telling = false
  let stopped = false
  let waitMs = SAY_AGAIN_AFTER_MS
  let again: ReturnType<typeof setTimeout> | null = null
  const look = async (): Promise<void> => {
    if (telling || stopped) {
      return
    }
    telling = true
    if (again) {
      clearTimeout(again)
      again = null
    }
    try {
      await tellUpdateFailure(dataDir)
    } catch (error) {
      console.warn('[orca-watchdog] a chat was not told its update failed', error)
    }
    // Still on file: the server could not say it yet.
    if ((await readUpdateFailure(dataDir)) && !stopped) {
      again = setTimeout(() => void look(), waitMs)
      again.unref?.()
      waitMs = Math.min(waitMs * 2, SAY_AT_LEAST_EVERY_MS)
    } else {
      waitMs = SAY_AGAIN_AFTER_MS
    }
    telling = false
  }
  await mkdir(dataDir, { recursive: true })
  const watcher = watch(dataDir, (_, changed) => {
    if (changed === name) {
      void look()
    }
  })
  watcher.on('error', (error) => console.warn('[orca-watchdog] could not watch its folder', error))
  watcher.unref()
  void look()
  return () => {
    stopped = true
    watcher.close()
    if (again) {
      clearTimeout(again)
    }
  }
}

async function setWatchdogUp(env: NodeJS.ProcessEnv, serverScript: string): Promise<void> {
  const config = await planWatchdogConfig({
    platform: process.platform,
    env,
    argv: process.argv,
    serverScript
  })
  if (!config) {
    return
  }
  const { configPath } = await prepareWatchdog({
    config,
    watchdogScript: join(dirname(serverScript), 'orca-watchdog-entry.js'),
    node: process.execPath,
    env
  })
  await refreshWatchdogSteps(configPath)
}

/** The updater keeps its lock open while it works; a file nobody holds opens for writing. */
async function isFileHeld(path: string): Promise<boolean> {
  try {
    await (await open(path, 'r+')).close()
    return false
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
  }
}

export function startOrcadWatchdogSide(env: NodeJS.ProcessEnv = process.env): void {
  const dataDir = watchdogDataDirFromEnv(env)
  if (!dataDir || env.ORCA_WATCHDOG === '0') {
    return
  }
  void watchForUpdateFailures(dataDir).then(
    (stop) => {
      stopTelling = stop
    },
    (error: unknown) => console.warn('[orca-watchdog] could not watch for failed updates', error)
  )
  const startedAtMs = ownStartedAtMs
  if (startedAtMs !== null) {
    const path = programPathOf(process.execPath, `"${process.execPath}"`)
    const recorder = startJobProcessRecorder({
      dataDir,
      server: { pid: process.pid, startedAtMs, path },
      rows: processRows
    })
    stopRecording = recorder.stop
    onChatProgramStarted(recorder.wake)
    void recorder.look()
  }
  void setWatchdogUp(env, process.argv[1] ?? '').catch((error: unknown) =>
    console.warn('[orca-watchdog] could not set the watchdog up', error)
  )
}

/** A stop was asked for. The updater holds its lock meanwhile: the chats then say it was an update. */
export async function noteStopAsked(
  serverScript: string = process.argv[1] ?? ''
): Promise<boolean> {
  stopRecording?.()
  stopTelling?.()
  const app = findAppFolder(serverScript)
  if (!app || !(await isFileHeld(join(app, 'build-releases', '.lock')))) {
    return false
  }
  setStructuredAgentSessionTeardownTrigger('update')
  recordAgentSessionRuntimeEnd('update')
  return true
}
