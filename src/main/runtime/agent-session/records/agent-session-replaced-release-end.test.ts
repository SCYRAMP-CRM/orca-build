import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  beginAgentSessionRuntimeRecord,
  readAgentSessionRuntimeEnds,
  recordAgentSessionRuntimeEnd
} from './agent-session-runtime-end-record'
import { appendWatchdogEvent } from '../../../../shared/orca-watchdog/watchdog-state-files'
import { markRunReplacedByUpdate, releaseSwitchedAtMs } from './agent-session-replaced-release-end'

let root: string
let stateDirectory: string
let watchdogDataDir: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'orca-release-end-'))
  stateDirectory = join(root, 'state')
  watchdogDataDir = join(root, 'watchdog')
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const causeOfFirstRun = () => readAgentSessionRuntimeEnds(stateDirectory, 0)?.get('run-1')

describe('a run ended by an update', () => {
  it('reads as an update when the release was switched after it started', async () => {
    beginAgentSessionRuntimeRecord(stateDirectory, 'run-1', 1_000)
    expect(causeOfFirstRun()).toBe('crash')
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: 2_000, watchdogDataDir })
    expect(causeOfFirstRun()).toBe('update')
  })

  it('stays a crash when the release did not change, or the watchdog saw it die', async () => {
    beginAgentSessionRuntimeRecord(stateDirectory, 'run-1', 1_000)
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: 500, watchdogDataDir })
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: null, watchdogDataDir })
    expect(causeOfFirstRun()).toBe('crash')
    appendWatchdogEvent(watchdogDataDir, {
      at: new Date(1_500).toISOString(),
      event: 'ended',
      cause: 'ended unexpectedly'
    })
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: 2_000, watchdogDataDir })
    expect(causeOfFirstRun()).toBe('crash')
  })

  it('reads a stop the updater asked for, just before the switch, as the update', async () => {
    beginAgentSessionRuntimeRecord(stateDirectory, 'run-1', 1_000)
    recordAgentSessionRuntimeEnd('quit', 400_000)
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: 900_000, watchdogDataDir })
    expect(causeOfFirstRun()).not.toBe('update')
    await markRunReplacedByUpdate({ stateDirectory, releaseSwitchedAtMs: 430_000, watchdogDataDir })
    expect(causeOfFirstRun()).toBe('update')
  })

  it('knows when the release link was switched, also after the updater renames it', async () => {
    const releases = join(root, 'app', 'build-releases')
    mkdirSync(join(releases, 'aaaa', 'out', 'orcad'), { recursive: true })
    writeFileSync(join(releases, 'aaaa', 'out', 'orcad', 'orcad-server.js'), '')
    // ast-grep-ignore: test-no-wall-clock -- compared with the file system's own times.
    const before = Date.now() - 1_000
    const next = join(root, 'app', 'build-current.next')
    symlinkSync(join(releases, 'aaaa'), next, 'junction')
    renameSync(next, join(root, 'app', 'build-current'))
    const throughLink = join(root, 'app', 'build-current', 'out', 'orcad', 'orcad-server.js')
    const resolved = join(releases, 'aaaa', 'out', 'orcad', 'orcad-server.js')
    expect(await releaseSwitchedAtMs(throughLink)).toBeGreaterThan(before)
    expect(await releaseSwitchedAtMs(resolved)).toBeGreaterThan(before)
    expect(await releaseSwitchedAtMs(join(root, 'elsewhere', 'server.js'))).toBeNull()
  })
})
