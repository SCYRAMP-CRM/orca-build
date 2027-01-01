// Every release brings its own watchdog: the server that starts copies it out of the release, so
// an update can remove old releases under a running watchdog. Making the task and the Stop shortcut
// are separate steps with their own way back; a new release only keeps what was made up to date.

import { createHash } from 'node:crypto'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readWatchdogConfig, type WatchdogConfig } from './watchdog-config'
import { EXIT_WAITER_PROGRAM, EXIT_WAITER_SOURCE } from './watchdog-exit-waiter'
import { exists } from './watchdog-setup-plan'
import { powerShellLiteral, runPowerShell } from './watchdog-windows-powershell'
import {
  registerWatchdogTaskScript,
  removeStopShortcutScript,
  removeWatchdogTaskScript,
  stopShortcutScript,
  WATCHDOG_TASK_NAME,
  type WatchdogTaskSpec
} from './watchdog-windows-task'

const KEPT_VERSIONS = 2

export type RunScript = (script: string) => Promise<string | null>
export type WatchdogStep = 'task' | 'shortcut'

const runDefault: RunScript = (script) => runPowerShell(script, 90_000)

function taskSpec(configPath: string, config: WatchdogConfig): WatchdogTaskSpec {
  const bin = join(config.dataDir, 'bin', config.version)
  return {
    name: config.taskName,
    node: join(bin, 'node.exe'),
    script: join(bin, 'orca-watchdog.js'),
    config: configPath
  }
}

/** Files only: nothing is registered and nothing starts. */
export async function prepareWatchdog(options: {
  config: Omit<WatchdogConfig, 'version' | 'taskName'>
  watchdogScript: string
  node: string
  env: NodeJS.ProcessEnv
  run?: RunScript
}): Promise<{ configPath: string; changed: boolean }> {
  const taskName = options.env.ORCA_WATCHDOG_TASK_NAME || WATCHDOG_TASK_NAME
  const body = { ...options.config, taskName }
  const version = createHash('sha256')
    .update(await readFile(options.watchdogScript))
    .update(JSON.stringify(body))
    .digest('hex')
    .slice(0, 12)
  const configPath = join(body.dataDir, 'config.json')
  const config: WatchdogConfig = { ...body, version }
  const spec = taskSpec(configPath, config)
  if (
    (await exists(spec.script)) &&
    (await exists(spec.node)) &&
    (await versionAt(configPath)) === version
  ) {
    return { configPath, changed: false }
  }
  await mkdir(join(body.dataDir, 'bin', version), { recursive: true })
  await copyFile(options.node, spec.node)
  await copyFile(options.watchdogScript, spec.script)
  // Written after the program it names, so a running watchdog never steps aside for nothing.
  await writeFile(`${configPath}.tmp`, JSON.stringify(config, null, 2), { mode: 0o600 })
  await rename(`${configPath}.tmp`, configPath)
  // Without the waiter only the exit code is unknown.
  await (options.run ?? runDefault)(
    `Add-Type -TypeDefinition ${powerShellLiteral(EXIT_WAITER_SOURCE)} -OutputType ConsoleApplication -OutputAssembly ${powerShellLiteral(join(body.dataDir, EXIT_WAITER_PROGRAM))};'built'`
  )
  return { configPath, changed: true }
}

function versionAt(configPath: string): Promise<string | null> {
  return readWatchdogConfig(configPath).then(
    (config) => config.version,
    () => null
  )
}

/** Which release each step was made for; no file, not made. */
function marker(config: WatchdogConfig, step: WatchdogStep): string {
  return join(config.dataDir, `made-${step}`)
}

/** The version a step points at; null for a step that was not made. */
export function stepMadeFor(config: WatchdogConfig, step: WatchdogStep): Promise<string | null> {
  return readFile(marker(config, step), 'utf8').catch(() => null)
}

export async function addWatchdogStep(
  configPath: string,
  step: WatchdogStep,
  run: RunScript = runDefault
): Promise<boolean> {
  const config = await readWatchdogConfig(configPath)
  const spec = taskSpec(configPath, config)
  const script =
    step === 'task'
      ? registerWatchdogTaskScript(spec)
      : stopShortcutScript({ ...spec, shortcut: config.shortcut })
  if ((await run(script)) === null) {
    return false
  }
  await writeFile(marker(config, step), config.version)
  return true
}

export async function removeWatchdogStep(
  configPath: string,
  step: WatchdogStep,
  run: RunScript = runDefault
): Promise<boolean> {
  const config = await readWatchdogConfig(configPath)
  const script =
    step === 'task'
      ? removeWatchdogTaskScript(config.taskName)
      : removeStopShortcutScript(config.shortcut)
  if ((await run(script)) === null) {
    return false
  }
  await rm(marker(config, step), { force: true })
  return true
}

/** After a new release: what was made before points at the new copy. A step never made stays so. */
export async function refreshWatchdogSteps(
  configPath: string,
  run: RunScript = runDefault
): Promise<WatchdogStep[]> {
  const config = await readWatchdogConfig(configPath)
  const refreshed: WatchdogStep[] = []
  for (const step of ['task', 'shortcut'] as const) {
    const madeFor = await stepMadeFor(config, step)
    if (madeFor !== null && madeFor !== config.version) {
      if (await addWatchdogStep(configPath, step, run)) {
        refreshed.push(step)
      }
    }
  }
  await removeOldVersions(config)
  return refreshed
}

/**
 * Only once the steps were brought up to date: a copy a step still points at stays, and of the
 * others the newest. The version still running keeps its files open, so a failed removal is left for
 * next time.
 */
async function removeOldVersions(config: WatchdogConfig): Promise<void> {
  const binDir = join(config.dataDir, 'bin')
  const inUse = [
    config.version,
    await stepMadeFor(config, 'task'),
    await stepMadeFor(config, 'shortcut')
  ]
  const old: { name: string; madeAt: number }[] = []
  for (const name of await readdir(binDir)) {
    if (!inUse.includes(name)) {
      old.push({ name, madeAt: (await stat(join(binDir, name))).mtimeMs })
    }
  }
  old.sort((a, b) => b.madeAt - a.madeAt)
  for (const { name } of old.slice(KEPT_VERSIONS - 1)) {
    try {
      await rm(join(binDir, name), { recursive: true, force: true })
    } catch {}
  }
}
