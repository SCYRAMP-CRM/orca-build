import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  readWanted,
  takeWatchdogRequest,
  writeWanted
} from '../../../shared/orca-watchdog/watchdog-state-files'
import { askForOrca, handOver, NOT_TAKEN, runWatchdog, stopOrca } from './orca-watchdog-commands'

let dataDir: string
let configPath: string

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'orca-watchdog-ask-'))
  configPath = join(dataDir, 'config.json')
  const command = { file: 'never-run.exe', args: [] }
  writeFileSync(
    configPath,
    JSON.stringify({
      version: 'v1',
      dataDir,
      taskName: 'Orca watchdog TEST',
      healthUrl: 'http://127.0.0.1:1/health',
      record: join(dataDir, 'build.json'),
      updateLock: join(dataDir, '.lock'),
      start: command,
      stop: command,
      sides: [],
      logs: [],
      shortcut: 'Stop TEST.lnk'
    })
  )
})

afterEach(() => {
  rmSync(dataDir, { recursive: true, force: true })
})

/** A watchdog that takes the ask as soon as its task is run. */
const takes = (kinds: string[]) => async () => {
  // ast-grep-ignore: test-no-wall-clock -- the asks are stamped with the real clock; only the difference matters.
  kinds.push(takeWatchdogRequest(dataDir, Date.now())?.kind ?? 'nothing')
  return true
}

describe('asking for Orca', () => {
  // A start made by the asker would stay in the asker's job.
  it('hands the start to the watchdog and launches nothing itself', async () => {
    const taken: string[] = []
    const launched: string[] = []
    const launch = async (command: { file: string }) => {
      launched.push(command.file)
      return { ok: true, detail: '' }
    }
    const deps = { runTask: takes(taken), probe: async () => true, launch }
    expect(await askForOrca(configPath, 'start', deps)).toBe(0)
    expect(await askForOrca(configPath, 'restart', deps)).toBe(0)
    expect(taken).toEqual(['start', 'restart'])
    expect(launched).toEqual([])
  })

  it('still starts Orca when the watchdog is missing or does not answer', async () => {
    const launched: string[] = []
    const launch = async (command: { file: string }) => {
      launched.push(command.file)
      return { ok: true, detail: '' }
    }
    expect(await askForOrca(configPath, 'start', { runTask: async () => false, launch })).toBe(0)
    const silent = { runTask: async () => true, takenWithinMs: 20, pauseMs: 5, launch }
    expect(await askForOrca(configPath, 'start', silent)).toBe(0)
    expect(launched).toEqual(['never-run.exe', 'never-run.exe'])
    expect(await handOver(configPath, { kind: 'stop' }, silent)).toBe(NOT_TAKEN)
    // ast-grep-ignore: test-no-wall-clock -- the asks are stamped with the real clock; only the difference matters.
    expect(takeWatchdogRequest(dataDir, Date.now())).toBeNull()
  })
})

describe('stopping Orca', () => {
  // A start holds the launcher, and its server is newer than the first stop.
  it('asks the launcher again while it is busy, and dates the stop anew', async () => {
    const stoppedAt: number[] = []
    const launch = async () => {
      stoppedAt.push(readWanted(dataDir)!.at)
      return stoppedAt.length < 3
        ? { ok: false, detail: 'RESULT=busy' }
        : { ok: true, detail: 'RESULT=stopped' }
    }
    expect(await stopOrca(configPath, 'stopped by you', { launch, pauseMs: 5 })).toBe(0)
    expect(stoppedAt).toHaveLength(3)
    expect(stoppedAt[2]).toBeGreaterThan(stoppedAt[0])
  })
})

describe('an old watchdog that read the new version at its start', () => {
  // Stopped on purpose: the watchdog looks, starts nothing, and then reads its config again.
  beforeEach(() => {
    writeWanted(dataDir, { wanted: 'stopped', reason: 'test', at: 1 })
    const config: object = JSON.parse(readFileSync(configPath, 'utf8'))
    writeFileSync(configPath, JSON.stringify({ ...config, timing: { tickMs: 1_000 } }))
  })

  // Longer than usual: the real loop, with its one-second shortest sleep.
  it('steps aside', async () => {
    expect(await runWatchdog(configPath, 'v0')).toBe(0)
  }, 20_000)

  // Longer than usual: the real loop, looked at over several of its sleeps.
  it('stays while the task still points at it, and leaves once it does not', async () => {
    writeFileSync(join(dataDir, 'made-task'), 'v0')
    let left = false
    const done = runWatchdog(configPath, 'v0').then((code) => {
      left = true
      return code
    })
    // ast-grep-ignore: test-no-real-time-wait -- the real loop reads files between its sleeps; two looks must pass.
    await new Promise((resolve) => setTimeout(resolve, 2_500))
    expect(left).toBe(false)
    writeFileSync(join(dataDir, 'made-task'), 'v1')
    expect(await done).toBe(0)
  }, 20_000)
})
