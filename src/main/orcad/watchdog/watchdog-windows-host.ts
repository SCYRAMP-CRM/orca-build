// Windows: the launcher starts and stops Orca and keeps the record of its process; this only reads
// the record and runs the launcher.

import { closeSync, openSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { uptime } from 'node:os'
import { join } from 'node:path'
import { spawnProcess } from '@orca/process-host'
import {
  endLeftoverJobProcesses,
  type ProcessRow
} from '../../../shared/orca-watchdog/job-process-record'
import type {
  WatchdogActionResult,
  WatchdogHost,
  WatchdogServerRecord
} from '../../../shared/orca-watchdog/watchdog-host'
import {
  keepRunLogs,
  updateFailurePath,
  writeUpdateFailure,
  type WatchdogUpdateAsk,
  type WatchdogUpdateFailure
} from '../../../shared/orca-watchdog/watchdog-state-files'
import type { WatchdogCommand, WatchdogConfig } from './watchdog-config'
import {
  listWindowsProcesses,
  readWindowsCpuSeconds,
  readWindowsFreeCommitMb,
  readWindowsHangFacts,
  readWindowsProcessIdentity,
  showWindowsNotice
} from './watchdog-windows-powershell'

/** The launcher waits for readiness itself; this only stops a launcher that hangs. */
const LAUNCHER_TIMEOUT_MS = 5 * 60_000
const SIDE_CONNECT_TIMEOUT_MS = 5_000
/** What the updater may be given as a commit: an id, or its own word for the first stage. */
const COMMIT = /^(?:[0-9a-f]{4,40}|legacy)$/i
/** A process id can be given to a new process: look again now and then, not on every tick. */
const IDENTITY_AGAIN_AFTER_MS = 5 * 60_000
const START_TOLERANCE_MS = 2_000

export type LauncherRecord = WatchdogServerRecord & { exePath: string }

export function parseLauncherRecord(text: string): LauncherRecord | null {
  try {
    const value: Record<string, unknown> = JSON.parse(text.replace(/^\uFEFF/, ''))
    const startedAtMs = Date.parse(String(value.creationTimeUtc))
    return typeof value.pid === 'number' && Number.isFinite(startedAtMs)
      ? { pid: value.pid, startedAtMs, exePath: String(value.exePath ?? '') }
      : null
  } catch {
    return null
  }
}

/** The updater holds its lock open unshared, so opening it fails; the hold ends with its process. */
export function isFileHeld(path: string): boolean {
  try {
    closeSync(openSync(path, 'r+'))
    return false
  } catch (error) {
    return !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
  }
}

/** The launcher writes to a file, never a pipe: what it starts inherits its handles for good. */
export function runLauncher(
  command: WatchdogCommand,
  outputPath: string,
  timeoutMs = LAUNCHER_TIMEOUT_MS
): Promise<WatchdogActionResult> {
  return new Promise((resolve) => {
    let output: number | 'ignore' = 'ignore'
    try {
      output = openSync(outputPath, 'w')
    } catch {}
    const finish = (ok: boolean, detail: string): void => {
      clearTimeout(timer)
      if (typeof output === 'number') {
        closeSync(output)
        output = 'ignore'
      }
      resolve({ ok, detail })
    }
    const child = spawnProcess({
      program: command.file,
      args: command.args,
      stdio: ['ignore', output, output]
    })
    const timer = setTimeout(() => {
      child.kill()
      finish(false, 'the launcher did not finish in time')
    }, timeoutMs)
    child.once('error', (error) => finish(false, error.message))
    child.once('exit', (code) => {
      let said = ''
      try {
        said = /^RESULT=.*$/m.exec(readFileSync(outputPath, 'utf8'))?.[0] ?? ''
      } catch {}
      finish(code === 0, said || `exit code ${code}`)
    })
  })
}

// Windows PowerShell started apart (`detached` means with no console there) exits at once, code 0,
// having run nothing. Node does run that way: it is started apart, and starts the script itself with
// a hidden console of its own.
// An update that fails leaves the note given for the chat that asked (empty when no chat did).
const RUN_AND_WAIT = `const [file,note,...run]=process.argv.slice(1);const end=(n)=>{if(n&&note)require('node:fs').writeFileSync(file,note);process.exit(n)};const c=require('node:child_process').spawn(run[0],run.slice(1),{stdio:'inherit',windowsHide:true});c.once('error',(e)=>{console.log(e.message);end(1)});c.once('exit',(n)=>end(n??1))`

/** Apart and unwaited: the updater stops and starts the server while this watchdog looks on. */
function startUpdate(
  command: WatchdogCommand,
  update: WatchdogUpdateAsk,
  outputPath: string,
  failurePath: string
): Promise<WatchdogActionResult> {
  const args = [
    '-Action',
    update.action === 'rollback' ? 'rollback' : 'publish',
    '-Execute',
    ...(update.commit === undefined ? [] : ['-Commit', update.commit]),
    ...(update.mode === 'backend' || update.mode === 'web-only' ? ['-Mode', update.mode] : []),
    ...(update.preserveDaemon ? ['-PreserveDaemon'] : [])
  ]
  const failure: WatchdogUpdateFailure | null = update.session
    ? { session: update.session, action: update.action, at: Date.now() }
    : null
  return new Promise((resolve) => {
    const output = openSync(outputPath, 'w')
    const child = spawnProcess({
      program: process.execPath,
      args: [
        '-e',
        RUN_AND_WAIT,
        '--',
        failurePath,
        failure ? JSON.stringify(failure) : '',
        command.file,
        ...command.args,
        ...args
      ],
      detached: true,
      stdio: ['ignore', output, output]
    })
    child.once('error', (error) => resolve({ ok: false, detail: error.message }))
    child.once('spawn', () => {
      child.unref()
      closeSync(output)
      resolve({ ok: true, detail: 'the updater was started' })
    })
  })
}

function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port })
    const done = (up: boolean): void => {
      socket.destroy()
      resolve(up)
    }
    socket.setTimeout(SIDE_CONNECT_TIMEOUT_MS, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

export async function probeHealth(url: string, timeoutMs: number): Promise<boolean> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    await response.arrayBuffer()
    // Any answer shows the server's event loop is turning; an error page is still an answer.
    return response.status < 500
  } catch {
    return false
  }
}

export function createWindowsWatchdogHost(
  config: WatchdogConfig,
  deps: {
    exitCode?: (pid: number) => number | null
    rows?: () => Promise<readonly ProcessRow[]>
    tellOwner?: (message: string) => void
  } = {}
): WatchdogHost {
  const launcherOutput = (name: string): string => join(config.dataDir, `launcher-${name}.log`)
  let verified: { key: string; at: number } | null = null
  const readRecord = (): LauncherRecord | null => {
    try {
      return parseLauncherRecord(readFileSync(config.record, 'utf8'))
    } catch {
      return null
    }
  }
  return {
    readRecord,
    isAlive: async (record) => {
      try {
        process.kill(record.pid, 0)
      } catch {
        verified = null
        return false
      }
      const key = `${record.pid}:${record.startedAtMs}`
      if (verified?.key === key && Date.now() - verified.at < IDENTITY_AGAIN_AFTER_MS) {
        return true
      }
      const identity = await readWindowsProcessIdentity(record.pid)
      // Unread is not proof of a stranger: the health request and the launcher still decide.
      if (identity && Math.abs(identity.startedAtMs - record.startedAtMs) > START_TOLERANCE_MS) {
        return false
      }
      if (identity) {
        verified = { key, at: Date.now() }
      }
      return true
    },
    probe: (timeoutMs) => probeHealth(config.healthUrl, timeoutMs),
    cpuSeconds: readWindowsCpuSeconds,
    updateHeld: () => isFileHeld(config.updateLock),
    bootedAtMs: () => Date.now() - uptime() * 1000,
    start: () => runLauncher(config.start, launcherOutput('start')),
    // The launcher ends a process only when its id, start time, path and command line match.
    runUpdate: async (update, busy) => {
      // Never run without the commit that was asked for: that would install another version.
      const badCommit = update.commit !== undefined && !COMMIT.test(update.commit)
      if (busy || badCommit) {
        const { session, action } = update
        if (session) {
          writeUpdateFailure(config.dataDir, { session, action, at: Date.now() })
        }
        const detail = busy ? 'another update is running' : 'refused: the commit is not a commit id'
        return { ok: false, detail }
      }
      return config.update
        ? startUpdate(
            config.update,
            update,
            launcherOutput('update'),
            updateFailurePath(config.dataDir)
          )
        : { ok: false, detail: 'no updater here' }
    },
    stopServer: () => runLauncher(config.stop, launcherOutput('stop')),
    sideServices: config.sides.map((side) => ({
      name: side.name,
      up: () => isListening(side.port),
      start: () => runLauncher(side.start, launcherOutput('side'))
    })),
    freeCommitMb: readWindowsFreeCommitMb,
    hangFacts: () => readWindowsHangFacts(),
    endLeftovers: () =>
      endLeftoverJobProcesses({
        dataDir: config.dataDir,
        rows: deps.rows ?? listWindowsProcesses,
        end: (pid) => process.kill(pid),
        ownPids: new Set([process.pid, process.ppid])
      }),
    exitCode: deps.exitCode ?? (() => null),
    keepLogs: (stamp) => keepRunLogs(join(config.dataDir, 'kept-logs'), config.logs, stamp),
    tellOwner: deps.tellOwner ?? showWindowsNotice
  }
}
