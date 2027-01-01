import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readWatchdogConfig } from './watchdog-config'
import {
  addWatchdogStep,
  prepareWatchdog,
  refreshWatchdogSteps,
  removeWatchdogStep
} from './watchdog-setup'
import { planWatchdogConfig, type WatchdogSetupInput } from './watchdog-setup-plan'
import { registerWatchdogTaskScript } from './watchdog-windows-task'

let root: string
let app: string
let userData: string

function write(path: string, text: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-watchdog-setup-'))
  app = join(root, "o'brien app")
  userData = join(root, 'data')
  write(join(app, 'support', 'orca-win.ps1'), 'if (@(Get-PortListeners 16793).Count -eq 0) {}')
  write(
    join(app, 'support', 'launchers', 'Start-Orca-Part.ps1'),
    "Ensure-Port 'Build filter  :16788' 16788 {"
  )
  write(join(app, 'support', 'release', 'browser-update.start.json'), '{}')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const input = (over: Partial<WatchdogSetupInput> = {}): WatchdogSetupInput => ({
  platform: 'win32',
  env: { ORCA_APP_FLAVOR: 'build', ORCA_USER_DATA: userData },
  argv: ['node', 'orcad-server.js', '--port', '16787'],
  serverScript: join(app, 'build-current', 'out', 'orcad', 'orcad-server.js'),
  ...over
})

describe('watchdog setup', () => {
  it("watches the way the launcher starts Orca, keeping the launcher's daemon rule", async () => {
    const plan = await planWatchdogConfig(input())
    expect(plan?.healthUrl).toBe('http://127.0.0.1:16787/web-index.html')
    expect(plan?.record).toBe(join(app, 'support', 'run', 'build.json'))
    expect(plan?.updateLock).toBe(join(app, 'build-releases', '.lock'))
    expect(plan?.start.args.join(' ')).toContain('orca-win.ps1 -Action start -Name build')
    expect(plan?.stop.args.at(-1)).toBe('-KeepDaemon')
    expect(plan?.sides.map((side) => [side.name, side.port])).toEqual([
      ['web filter', 16788],
      ['update service', 16793]
    ])
  })

  it('asks for health at the address the server is bound to', async () => {
    for (const [bind, host] of [
      ['127.0.0.1', '127.0.0.1'],
      ['0.0.0.0', '127.0.0.1'],
      ['100.64.1.20', '100.64.1.20'],
      ['::', '[::1]'],
      ['fd7a::1', '[fd7a::1]']
    ]) {
      const argv = ['node', 'orcad-server.js', '--bind', bind, '--port', '16787']
      expect((await planWatchdogConfig(input({ argv })))?.healthUrl).toBe(
        `http://${host}:16787/web-index.html`
      )
    }
  })

  it('watches only an installed Build on Windows that did not turn it off', async () => {
    expect(await planWatchdogConfig(input({ platform: 'linux' }))).toBeNull()
    expect(await planWatchdogConfig(input({ env: { ORCA_APP_FLAVOR: 'dev' } }))).toBeNull()
    expect(
      await planWatchdogConfig(
        input({ env: { ORCA_APP_FLAVOR: 'build', ORCA_USER_DATA: userData, ORCA_WATCHDOG: '0' } })
      )
    ).toBeNull()
    expect(
      await planWatchdogConfig(input({ serverScript: join(root, 'x', 'orcad-server.js') }))
    ).toBeNull()
  })

  const files = () => {
    const script = join(root, 'orca-watchdog-entry.js')
    const node = join(root, 'node.exe')
    writeFileSync(script, 'one')
    writeFileSync(node, 'runtime')
    const ran: string[] = []
    const run = async (command: string) => {
      ran.push(command)
      return 'ok'
    }
    const prepare = async () =>
      prepareWatchdog({
        config: (await planWatchdogConfig(input()))!,
        watchdogScript: script,
        node,
        env: { ORCA_WATCHDOG_TASK_NAME: 'Orca watchdog TEST' },
        run
      })
    return { script, ran, run, prepare }
  }

  it('comes with the release as files only: no task and no shortcut', async () => {
    const { ran, run, prepare } = files()
    const { configPath, changed } = await prepare()
    expect(changed).toBe(true)
    const config = await readWatchdogConfig(configPath)
    const bin = join(userData, 'watchdog', 'bin', config.version)
    expect(readFileSync(join(bin, 'orca-watchdog.js'), 'utf8')).toBe('one')
    expect(existsSync(join(bin, 'node.exe'))).toBe(true)
    expect(await refreshWatchdogSteps(configPath, run)).toEqual([])
    expect(ran.join('\n')).not.toMatch(/ScheduledTask|CreateShortcut/)
    expect((await prepare()).changed).toBe(false)
  })

  it('makes and removes each step on its own, and a new release keeps only what was made', async () => {
    const { script, ran, run, prepare } = files()
    const { configPath } = await prepare()
    expect(await addWatchdogStep(configPath, 'task', run)).toBe(true)
    expect(ran.at(-1)).toContain("'Orca watchdog TEST'")
    writeFileSync(script, 'two')
    await prepare()
    expect(await refreshWatchdogSteps(configPath, run)).toEqual(['task'])
    expect(await removeWatchdogStep(configPath, 'task', run)).toBe(true)
    expect(ran.at(-1)).toContain('Unregister-ScheduledTask')
    writeFileSync(script, 'three')
    await prepare()
    expect(await refreshWatchdogSteps(configPath, run)).toEqual([])
  })

  it('keeps the copy the task points at until the task was brought up to date', async () => {
    const { script, run, prepare } = files()
    const { configPath } = await prepare()
    await addWatchdogStep(configPath, 'task', run)
    const bin = join(userData, 'watchdog', 'bin')
    const versions = [(await readWatchdogConfig(configPath)).version]
    for (const text of ['two', 'three']) {
      writeFileSync(script, text)
      await prepare()
      expect(await refreshWatchdogSteps(configPath, async () => null)).toEqual([])
      versions.push((await readWatchdogConfig(configPath)).version)
    }
    expect(versions.map((version) => existsSync(join(bin, version)))).toEqual([true, true, true])
    expect(await refreshWatchdogSteps(configPath, run)).toEqual(['task'])
    expect(versions.map((version) => existsSync(join(bin, version)))).toEqual([false, true, true])
  })

  it('does not count a step the system refused', async () => {
    const { run, prepare } = files()
    const { configPath } = await prepare()
    expect(await addWatchdogStep(configPath, 'task', async () => null)).toBe(false)
    expect(await refreshWatchdogSteps(configPath, run)).toEqual([])
  })

  it('asks for a task in the signed-in session, at normal priority, with a quoted path', () => {
    const task = registerWatchdogTaskScript({
      name: 'Orca watchdog TEST',
      node: "C:\\o'brien\\node.exe",
      script: 'C:\\w.js',
      config: 'C:\\c.json'
    })
    expect(task).toContain('-LogonType Interactive -RunLevel Limited')
    expect(task).toContain('-AtLogOn')
    expect(task).toContain('-Priority 4')
    expect(task).toContain("o''brien")
    expect(task).not.toContain('Password')
  })
})
