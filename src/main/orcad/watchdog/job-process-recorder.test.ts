import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  readSeenProcessRecord,
  type ProcessRow
} from '../../../shared/orca-watchdog/job-process-record'
import { startJobProcessRecorder } from './job-process-recorder'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-job-recorder-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const row = (pid: number, ppid: number): ProcessRow => ({
  pid,
  ppid,
  startedAtMs: pid * 1_000,
  path: `${pid}.exe`,
  command: `${pid}.exe`
})

describe('job process recorder', () => {
  it('keeps the last good record through a failed read and past its own stop', async () => {
    let rows = [row(10, 1), row(11, 10)]
    const recorder = startJobProcessRecorder({
      dataDir: dir,
      server: { pid: 10, startedAtMs: 10_000, path: '10.exe' },
      rows: async () => rows,
      everyMs: 60_000
    })
    await recorder.look()
    rows = []
    await recorder.look()
    expect(readSeenProcessRecord(dir)?.processes.map((entry) => entry.pid)).toEqual([11])
    // Stopped, it keeps what ran then, also once the programs' parents have gone.
    recorder.stop()
    rows = [row(10, 1)]
    await recorder.look()
    expect(readSeenProcessRecord(dir)?.processes.map((entry) => entry.pid)).toEqual([11])
  })
})
