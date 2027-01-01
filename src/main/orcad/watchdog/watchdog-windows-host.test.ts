import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearUpdateFailure,
  readUpdateFailure
} from '../../../shared/orca-watchdog/watchdog-state-reads'
import {
  createWindowsWatchdogHost,
  isFileHeld,
  parseLauncherRecord,
  runLauncher
} from './watchdog-windows-host'
import { powerShellLiteral, windowsPowerShellPath } from './watchdog-windows-powershell'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-watchdog-host-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('watchdog Windows host', () => {
  it("reads the launcher's record of the server", () => {
    const text =
      '\uFEFF{"pid":42,"creationTimeUtc":"2026-01-02T03:04:05.1234567Z","exePath":"C:\\\\n.exe"}'
    expect(parseLauncherRecord(text)).toEqual({
      pid: 42,
      startedAtMs: Date.parse('2026-01-02T03:04:05.123Z'),
      exePath: 'C:\\n.exe'
    })
    expect(parseLauncherRecord('{half')).toBeNull()
  })

  it('answers with what the launcher said, also when it fails or hangs', async () => {
    const node = (code: string) => ({ file: process.execPath, args: ['-e', code] })
    const output = join(dir, 'out.log')
    expect(await runLauncher(node("console.log('RESULT=started')"), output)).toEqual({
      ok: true,
      detail: 'RESULT=started'
    })
    expect(await runLauncher(node('process.exit(4)'), output)).toEqual({
      ok: false,
      detail: 'exit code 4'
    })
    expect(await runLauncher(node('setInterval(()=>{},1000)'), output, 500)).toMatchObject({
      ok: false
    })
  })

  it.runIf(process.platform === 'win32')(
    "sees the updater's lock while it is held, and not after",
    async () => {
      const lock = join(dir, '.lock')
      expect(isFileHeld(lock)).toBe(false)
      writeFileSync(lock, '')
      expect(isFileHeld(lock)).toBe(false)
      // The same way the updater takes it: shared with nobody.
      const holder = spawn(
        windowsPowerShellPath(),
        [
          '-NoProfile',
          '-Command',
          `$f=[IO.File]::Open(${powerShellLiteral(lock)},'OpenOrCreate','ReadWrite','None');'held';[Console]::In.ReadLine()|Out-Null`
        ],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }
      )
      await new Promise((resolve) => holder.stdout.once('data', resolve))
      expect(isFileHeld(lock)).toBe(true)
      const gone = new Promise((resolve) => holder.once('exit', resolve))
      holder.stdin.end('\n')
      await gone
      expect(isFileHeld(lock)).toBe(false)
    },
    60_000
  )

  // The updater is a PowerShell script, started apart so that it outlives the watchdog.
  it.runIf(process.platform === 'win32')(
    'really runs the updater a chat asked for, and records a failure for that chat',
    async () => {
      const script = join(dir, 'update.ps1')
      writeFileSync(script, "Write-Output ('RESULT=ran ' + ($args -join ' '))")
      const unused = { file: 'unused', args: [] }
      const host = createWindowsWatchdogHost({
        version: 'test',
        dataDir: dir,
        taskName: 'unused',
        healthUrl: 'http://127.0.0.1:9/',
        record: join(dir, 'record.json'),
        updateLock: join(dir, '.lock'),
        start: unused,
        stop: unused,
        update: {
          file: windowsPowerShellPath(),
          args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script]
        },
        sides: [],
        logs: [],
        shortcut: 'unused'
      })
      const asked = {
        action: 'publish' as const,
        commit: 'abc123',
        preserveDaemon: true,
        session: 'chat-1'
      }
      expect(await host.runUpdate(asked, false)).toMatchObject({ ok: true })
      await vi.waitFor(
        () =>
          expect(readFileSync(join(dir, 'launcher-update.log'), 'utf8')).toContain(
            'RESULT=ran -Action publish -Execute -Commit abc123 -PreserveDaemon'
          ),
        { timeout: 30_000, interval: 200 }
      )
      // It ran to the end without error, so the chat has nothing to be told.
      expect(await readUpdateFailure(dir)).toBeNull()
      expect(await host.runUpdate(asked, true)).toMatchObject({ ok: false })
      expect(await readUpdateFailure(dir)).toMatchObject({ session: 'chat-1' })
      await clearUpdateFailure(dir)
      // A commit that is not one is refused; the updater is not run without it.
      for (const commit of ['build-885e46a0', 'abc123; exit', '']) {
        expect(await host.runUpdate({ ...asked, commit }, false)).toMatchObject({ ok: false })
        expect(await readUpdateFailure(dir)).toMatchObject({ session: 'chat-1' })
        await clearUpdateFailure(dir)
      }
      writeFileSync(script, 'exit 3')
      await host.runUpdate(asked, false)
      await vi.waitFor(
        async () =>
          expect(await readUpdateFailure(dir)).toMatchObject({
            session: 'chat-1',
            action: 'publish'
          }),
        { timeout: 30_000, interval: 200 }
      )
    },
    90_000
  )
})
