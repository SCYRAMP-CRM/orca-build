// `run` watches; `stop`, `start` and `restart` are the buttons; `status` says what the watchdog knows.
// A chat's script is below the server, so the watchdog starts and stops Orca for it, from outside.

import { createHash } from 'node:crypto'
import { createServer } from 'node:net'
import { basename, dirname, join } from 'node:path'
import {
  appendWatchdogEvent,
  isWatchdogRequestWaiting,
  readWanted,
  withdrawWatchdogRequest,
  writeWanted,
  writeWatchdogRequest,
  type WatchdogRequest,
  type WatchdogEvent
} from '../../../shared/orca-watchdog/watchdog-state-files'
import { lastWatchdogRecovery } from '../../../shared/orca-watchdog/watchdog-state-reads'
import { WatchdogLoop } from '../../../shared/orca-watchdog/watchdog-loop'
import { readWatchdogConfig, watchdogTiming, type WatchdogConfig } from './watchdog-config'
import { createExitWaiter, EXIT_WAITER_PROGRAM } from './watchdog-exit-waiter'
import { stepMadeFor } from './watchdog-setup'
import { createWindowsWatchdogHost, probeHealth, runLauncher } from './watchdog-windows-host'
import { runPowerShell } from './watchdog-windows-powershell'
import { startWatchdogTaskScript } from './watchdog-windows-task'

function record(config: WatchdogConfig, event: Omit<WatchdogEvent, 'at'>): void {
  appendWatchdogEvent(config.dataDir, { at: new Date().toISOString(), ...event })
}

/** One watchdog for one data folder: the second finds the name taken and leaves. */
function claimSingleInstance(dataDir: string): Promise<boolean> {
  const key = createHash('sha256').update(dataDir.toLowerCase()).digest('hex').slice(0, 24)
  const name =
    process.platform === 'win32' ? `\\\\.\\pipe\\orca-watchdog-${key}` : join(dataDir, 'lock.sock')
  return new Promise((resolve) => {
    const server = createServer((socket) => socket.destroy())
    server.once('error', () => resolve(false))
    server.listen(name, () => resolve(true))
    server.unref()
  })
}

/** The setup copies each version's program into a folder named after it. */
export async function runWatchdog(
  configPath: string,
  ownVersion = basename(dirname(process.argv[1] ?? ''))
): Promise<number> {
  let config = await readWatchdogConfig(configPath)
  if (!(await claimSingleInstance(config.dataDir))) {
    return 0
  }
  record(config, { event: 'watchdog-started', pid: process.pid })
  let wake: (() => void) | null = null
  const waiter = createExitWaiter(join(dirname(configPath), EXIT_WAITER_PROGRAM), () => wake?.())
  const host = createWindowsWatchdogHost(config, {
    exitCode: (pid) => waiter.code(pid),
    ...(config.notify === false ? { tellOwner: () => {} } : {})
  })
  const loop = new WatchdogLoop({
    host,
    dataDir: config.dataDir,
    timing: watchdogTiming(config),
    log: (event) => record(config, event)
  })
  for (;;) {
    let waitMs = watchdogTiming(config).tickMs
    try {
      waitMs = await loop.tick()
      const server = host.readRecord()
      if (server) {
        waiter.watch(server.pid)
      }
    } catch (error) {
      // A look that failed (a starved machine, a file being replaced) is tried again.
      record(config, {
        event: 'waiting',
        cause: 'the watchdog could not look',
        detail: String(error)
      })
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, Math.max(1_000, waitMs))
      wake = () => {
        clearTimeout(timer)
        resolve()
      }
    })
    wake = null
    let next = config
    try {
      next = await readWatchdogConfig(configPath)
    } catch {}
    // Also for an old program that read the new version at its start. While the task still points at
    // this one, it stays: stepping aside would only start it again, or nothing.
    if (next.version !== ownVersion && (await stepMadeFor(next, 'task')) !== ownVersion) {
      // The system starts the new version within a minute.
      waiter.stop()
      return 0
    }
    config = next
  }
}

export async function stopOrca(
  configPath: string,
  reason: string,
  deps: AskDeps = {}
): Promise<number> {
  const config = await readWatchdogConfig(configPath)
  const launch = deps.launch ?? runLauncher
  const stop = () => {
    // Dated anew each time: a server that a start made meanwhile is meant to stop too.
    writeWanted(config.dataDir, { wanted: 'stopped', reason, at: Date.now() })
    return launch(config.stop, join(config.dataDir, 'launcher-stop.log'))
  }
  record(config, { event: 'stopped', cause: reason })
  let result = await stop()
  // The launcher does one thing at a time, and a start takes it a while.
  const until = Date.now() + (deps.busyWithinMs ?? BUSY_WITHIN_MS)
  while (!result.ok && result.detail === 'RESULT=busy' && Date.now() < until) {
    await pause(deps.pauseMs ?? 3_000)
    result = await stop()
  }
  process.stdout.write(`${result.ok ? 'Orca is stopped.' : `Stop failed: ${result.detail}`}\n`)
  return result.ok ? 0 : 1
}

export type AskDeps = {
  runTask?: (name: string) => Promise<boolean>
  probe?: (url: string) => Promise<boolean>
  launch?: typeof runLauncher
  takenWithinMs?: number
  busyWithinMs?: number
  pauseMs?: number
}

const TAKEN_WITHIN_MS = 60_000
const BUSY_WITHIN_MS = 3 * 60_000
/** The caller does it itself: there is no watchdog, or it does not answer. */
export const NOT_TAKEN = 3

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** For a script of the server's own chat: a stop of the server's tree would end it halfway. */
export async function handOver(
  configPath: string,
  ask: Omit<WatchdogRequest, 'at'>,
  deps: AskDeps = {}
): Promise<number> {
  const config = await readWatchdogConfig(configPath)
  writeWatchdogRequest(config.dataDir, { ...ask, at: Date.now() })
  const runTask =
    deps.runTask ??
    (async (name: string) => (await runPowerShell(startWatchdogTaskScript(name), 30_000)) !== null)
  if (await runTask(config.taskName)) {
    const until = Date.now() + (deps.takenWithinMs ?? TAKEN_WITHIN_MS)
    while (Date.now() < until) {
      if (!isWatchdogRequestWaiting(config.dataDir)) {
        process.stdout.write(`The watchdog took the ${ask.kind}.\n`)
        return 0
      }
      await pause(deps.pauseMs ?? 1_000)
    }
  }
  withdrawWatchdogRequest(config.dataDir)
  process.stdout.write('The watchdog did not take it.\n')
  return NOT_TAKEN
}

/** The buttons. Without a watchdog they still work, through the launcher. */
export async function askForOrca(
  configPath: string,
  ask: 'start' | 'restart',
  deps: AskDeps = {}
): Promise<number> {
  const config = await readWatchdogConfig(configPath)
  writeWanted(config.dataDir, { wanted: 'running', reason: `${ask} asked`, at: Date.now() })
  if ((await handOver(configPath, { kind: ask }, deps)) !== 0) {
    const launch = deps.launch ?? runLauncher
    if (ask === 'restart') {
      await launch(config.stop, join(config.dataDir, 'launcher-stop.log'))
    }
    const result = await launch(config.start, join(config.dataDir, 'launcher-start.log'))
    process.stdout.write(`${result.ok ? 'Orca is running.' : `Start failed: ${result.detail}`}\n`)
    return result.ok ? 0 : 1
  }
  if (ask === 'restart') {
    return 0
  }
  const probe = deps.probe ?? ((url: string) => probeHealth(url, 5_000))
  const until = Date.now() + watchdogTiming(config).startAllowanceMs
  while (Date.now() < until) {
    if (await probe(config.healthUrl)) {
      process.stdout.write('Orca is running.\n')
      return 0
    }
    await pause(deps.pauseMs ?? 2_000)
  }
  process.stdout.write('Orca has not answered yet. The watchdog keeps trying.\n')
  return 1
}

export async function printStatus(configPath: string): Promise<number> {
  const config = await readWatchdogConfig(configPath)
  process.stdout.write(
    `${JSON.stringify({
      wanted: readWanted(config.dataDir),
      lastRecovery: await lastWatchdogRecovery(config.dataDir)
    })}\n`
  )
  return 0
}
