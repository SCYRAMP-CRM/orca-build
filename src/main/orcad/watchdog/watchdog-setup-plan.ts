// What the watchdog should watch, read from the launcher that started this server: one source for
// how Orca starts, so the watchdog can never start it another way.

import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { resolveOrcadBindHost } from '../../../shared/remote-runtime/orcad-lifecycle/orcad-bind-address'
import type { WatchdogCommand, WatchdogConfig } from './watchdog-config'
import { WATCHDOG_STOP_SHORTCUT } from './watchdog-windows-task'
import { windowsPowerShellPath } from './watchdog-windows-powershell'

export type WatchdogSetupInput = {
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  argv: readonly string[]
  /** The server script as it was run, through the release link or resolved. */
  serverScript: string
}

/** The folder that holds the launcher and the releases; null for a server not installed that way. */
export function findAppFolder(serverScript: string): string | null {
  let directory = dirname(serverScript)
  for (let parent = dirname(directory); parent !== directory; parent = dirname(directory)) {
    const name = basename(directory)
    if (name === 'build-current' || name === 'build-releases') {
      return parent
    }
    directory = parent
  }
  return null
}

export function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false
  )
}

function readText(path: string): Promise<string> {
  return readFile(path, 'utf8').catch(() => '')
}

function portFrom(text: string, pattern: RegExp): number | null {
  const port = Number(pattern.exec(text)?.[1])
  return Number.isInteger(port) && port > 0 ? port : null
}

/** Where this server answers from this PC: its own address when it was bound to one. */
function healthHost(argv: readonly string[]): string {
  const at = argv.indexOf('--bind')
  const bound = resolveOrcadBindHost(at === -1 ? undefined : argv[at + 1])
  if (bound === '0.0.0.0') {
    return '127.0.0.1'
  }
  if (bound === '::') {
    return '[::1]'
  }
  return bound.includes(':') ? `[${bound}]` : bound
}

export async function planWatchdogConfig(
  input: WatchdogSetupInput
): Promise<Omit<WatchdogConfig, 'version' | 'taskName'> | null> {
  const { env, argv, platform } = input
  const app = findAppFolder(input.serverScript)
  const userData = env.ORCA_USER_DATA ?? env.ORCA_USER_DATA_PATH
  const port = Number(argv[argv.indexOf('--port') + 1])
  // The owner's own Build only: Dev is rebuilt and restarted by hand.
  if (
    platform !== 'win32' ||
    env.ORCA_WATCHDOG === '0' ||
    env.ORCA_APP_FLAVOR !== 'build' ||
    !app ||
    !userData ||
    !Number.isInteger(port)
  ) {
    return null
  }
  const support = join(app, 'support')
  const launcher = join(support, 'orca-win.ps1')
  if (!(await exists(launcher))) {
    return null
  }
  const script = (file: string, args: string[]): WatchdogCommand => ({
    file: windowsPowerShellPath(env),
    args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file, ...args]
  })
  const target = ['-Name', 'build', '-Mode', 'backend']
  const start = script(launcher, ['-Action', 'start', ...target])
  const sides: WatchdogConfig['sides'] = []
  const starter = join(support, 'launchers', 'Start-Orca-Part.ps1')
  const filterPort = portFrom(await readText(starter), /Ensure-Port\s+'Build filter[^']*'\s+(\d+)/)
  if (filterPort) {
    sides.push({
      name: 'web filter',
      port: filterPort,
      start: script(starter, ['-Target', 'build'])
    })
  }
  const updatePort = portFrom(await readText(launcher), /Get-PortListeners\s+(\d+)\)\.Count/)
  if (updatePort && (await exists(join(support, 'release', 'browser-update.start.json')))) {
    // The launcher's start also starts the update service when it is not listening.
    sides.push({ name: 'update service', port: updatePort, start })
  }
  const updater = join(support, 'release', 'update-build.ps1')
  return {
    shortcut: env.ORCA_WATCHDOG_SHORTCUT || WATCHDOG_STOP_SHORTCUT,
    ...(env.ORCA_WATCHDOG_NOTIFY === '0' ? { notify: false } : {}),
    ...((await exists(updater)) ? { update: script(updater, []) } : {}),
    dataDir: join(userData, 'watchdog'),
    healthUrl: `http://${healthHost(argv)}:${port}/web-index.html`,
    record: join(support, 'run', 'build.json'),
    updateLock: join(app, 'build-releases', '.lock'),
    start,
    stop: script(launcher, ['-Action', 'stop', ...target, '-KeepDaemon']),
    sides,
    logs: ['build.err.log', 'build.out.log'].map((name) => join(app, 'logs', name))
  }
}
