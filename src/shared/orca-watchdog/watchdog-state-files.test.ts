import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendWatchdogEvent, keepRunLogs, readWanted, writeWanted } from './watchdog-state-files'
import { lastWatchdogRecovery } from './watchdog-state-reads'

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-watchdog-files-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('watchdog files', () => {
  it('keeps what is wanted across readers', () => {
    expect(readWanted(dir)).toBeNull()
    writeWanted(dir, { wanted: 'stopped', reason: 'owner', at: 5 })
    expect(readWanted(dir)).toEqual({ wanted: 'stopped', reason: 'owner', at: 5 })
    writeFileSync(join(dir, 'wanted.json'), '{half')
    expect(readWanted(dir)).toBeNull()
  })

  it('appends events and answers with the last recovery, past a torn line', async () => {
    appendWatchdogEvent(dir, { at: '2026-01-01T00:00:00.000Z', event: 'recovered', cause: 'a' })
    appendWatchdogEvent(dir, { at: '2026-01-02T00:00:00.000Z', event: 'recovered', cause: 'b' })
    writeFileSync(join(dir, 'events.jsonl'), '{"at":', { flag: 'a' })
    expect(await lastWatchdogRecovery(dir)).toEqual({ at: '2026-01-02T00:00:00.000Z', cause: 'b' })
  })

  it('keeps the logs of bad runs up to a count and a size, newest first', () => {
    const log = join(dir, 'build.err.log')
    const kept = join(dir, 'kept')
    for (const stamp of ['1', '2', '3', '4']) {
      writeFileSync(log, `run ${stamp} ${'x'.repeat(100)}`)
      keepRunLogs(kept, [log, join(dir, 'absent.log')], stamp, { count: 3, bytes: 10_000 })
    }
    expect(readdirSync(kept).sort()).toEqual([
      '2-build.err.log',
      '3-build.err.log',
      '4-build.err.log'
    ])
    keepRunLogs(kept, [log], '5', { count: 3, bytes: 150 })
    expect(readdirSync(kept)).toEqual(['5-build.err.log'])
    expect(readFileSync(join(kept, '5-build.err.log'), 'utf8')).toContain('run 4')
  })
})
