import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { commitLevel, startOrcadMemoryWatch } from './orcad-memory-watch'
import {
  parseCommitCounterLine,
  watchWindowsCommit,
  type CommitReading
} from './windows-commit-counters'

const GB = 1024 ** 3
const roots: string[] = []

const reading = (freeGB: number): CommitReading => ({
  committedBytes: (80 - freeGB) * GB,
  limitBytes: 80 * GB,
  privateBytes: GB
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('Windows commit counters', () => {
  it('reads a data line and skips the header', () => {
    expect(
      parseCommitCounterLine(
        '"12/31/2026 21:38:23.926","57534533632.000000","86205886464.000000","20410368.000000"\r'
      )
    ).toEqual({
      committedBytes: 57534533632,
      limitBytes: 86205886464,
      privateBytes: 20410368
    })
    expect(
      parseCommitCounterLine('"(PDH-CSV 4.0)","\\\\PC\\Memory\\Committed Bytes","x"')
    ).toBeNull()
    expect(parseCommitCounterLine('"time","5.0","10.0"," "')?.privateBytes).toBeNull()
    expect(parseCommitCounterLine('')).toBeNull()
  })

  it('joins lines split between two reads', async () => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(),
      unref: () => {},
      kill: vi.fn()
    })
    const seen: CommitReading[] = []
    const stop = watchWindowsCommit(
      (value) => seen.push(value),
      10,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a test double; only the members given here are used.
      () => child as unknown as ChildProcess
    )
    child.stdout.write('"t","5.0","1')
    child.stdout.write('0.0","1.0"\r\n')
    await vi.waitFor(() =>
      expect(seen).toEqual([{ committedBytes: 5, limitBytes: 10, privateBytes: 1 }])
    )
    stop()
    expect(child.kill).toHaveBeenCalled()
  })

  it('gives up when the counters never answer, and does not throw when a start fails', () => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const start = vi.fn(() => {
      throw new Error('spawn failed')
    })
    const stop = watchWindowsCommit(() => {}, 10, start)
    vi.advanceTimersByTime(10 * 60_000)
    expect(start).toHaveBeenCalledTimes(3)
    expect(warn).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('commit levels', () => {
  it('starts under 8 GB and 3 GB free and ends only well above', () => {
    expect(commitLevel(reading(20), 'ok')).toBe('ok')
    expect(commitLevel(reading(7), 'ok')).toBe('short')
    expect(commitLevel(reading(2), 'short')).toBe('critical')
    expect(commitLevel(reading(3.5), 'critical')).toBe('critical')
    expect(commitLevel(reading(9), 'short')).toBe('short')
    expect(commitLevel(reading(11), 'short')).toBe('ok')
  })
})

describe('server memory watch', () => {
  it('warns once as each level is reached and leaves figures in the file', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const directory = mkdtempSync(join(tmpdir(), 'orca-memory-watch-'))
    roots.push(directory)
    const notify = vi.fn()
    let push: (value: CommitReading) => void = () => {}
    const stop = startOrcadMemoryWatch({
      notify,
      directory,
      platform: 'win32',
      watchCommit: (onReading) => {
        push = onReading
        return () => {}
      }
    })

    for (const free of [30, 7, 6, 2, 2, 30]) {
      push(reading(free))
    }
    stop()

    expect(notify.mock.calls.map(([notice]) => notice.id)).toEqual([
      'memory-short',
      'memory-critical'
    ])
    const lines = readFileSync(join(directory, 'orcad-memory.ndjson'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(lines.map((line) => line.level)).toEqual(['ok', 'short', 'critical', 'ok'])
    expect(lines[2]).toMatchObject({ commitUsedMB: 78 * 1024, commitLimitMB: 80 * 1024 })
    // Figures only: nothing that could hold a name, a path or anyone's text.
    for (const line of lines) {
      for (const [key, value] of Object.entries(line)) {
        expect(key === 't' || key === 'level' || value === null || typeof value === 'number').toBe(
          true
        )
      }
    }
  })
})
