import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  endLeftoverJobProcesses,
  isSameProcess,
  jobProcessesOf,
  programPathOf,
  readSeenProcessRecord,
  writeSeenProcessRecord,
  type ProcessRow
} from './job-process-record'

const row = (pid: number, ppid: number, path: string, startedAtMs = pid * 10_000): ProcessRow => ({
  pid,
  ppid,
  startedAtMs,
  path,
  command: `"${path}" run`
})

const server = { pid: 1, startedAtMs: 10_000, path: 'node.exe' }
const agent = row(2, 1, 'claude.exe')
const tool = row(3, 2, 'bun.exe')
const daemon = { ...row(4, 1, 'node.exe'), command: 'node.exe daemon-entry.js' }
const terminal = row(5, 4, 'powershell.exe')
const stranger = row(6, 99, 'chrome.exe')

let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-job-processes-'))
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('job process record', () => {
  it("records the jobs' programs and never the terminal daemon or its terminals", () => {
    const rows = [agent, tool, daemon, terminal, stranger]
    expect(jobProcessesOf(server, rows).map((entry) => entry.pid)).toEqual([2, 3])
  })

  it('leaves a program whose parent has ended: a chat set it loose', () => {
    expect(jobProcessesOf(server, [tool])).toEqual([])
  })

  it('ends what was recorded and its later children, and nothing else', async () => {
    await writeSeenProcessRecord(dir, {
      serverPid: 1,
      recordedAt: 0,
      processes: jobProcessesOf(server, [agent, tool, daemon, terminal])
    })
    const reused = row(2, 7, 'claude.exe', 900_000)
    const spawnedSince = row(8, 3, 'vitest.exe')
    const ended: number[] = []
    await endLeftoverJobProcesses({
      dataDir: dir,
      rows: async () => [reused, tool, spawnedSince, daemon, terminal, stranger],
      end: (pid) => ended.push(pid),
      ownPids: new Set([200])
    })
    expect(ended).toEqual([8, 3])
    expect(readSeenProcessRecord(dir)).toBeNull()
  })

  it('knows a program by its id, start time and file', () => {
    const recorded = { pid: 2, startedAtMs: 20_000, path: 'C:\\tools\\claude.exe' }
    expect(isSameProcess(recorded, agent)).toBe(true)
    expect(isSameProcess(recorded, { ...agent, startedAtMs: 90_000 })).toBe(false)
    expect(isSameProcess(recorded, { ...agent, path: 'chrome.exe' })).toBe(false)
  })

  it('takes no list but its own: the memory guard’s holds loose programs too', async () => {
    writeFileSync(
      join(dir, 'job-processes.json'),
      JSON.stringify({
        serverPid: 1,
        recordedAt: 0,
        processes: [{ pid: 2, startedAtMs: 20_000, path: 'claude.exe', job: 'chat-1' }]
      })
    )
    const ended: number[] = []
    await endLeftoverJobProcesses({
      dataDir: dir,
      rows: async () => [agent, stranger],
      end: (pid) => ended.push(pid),
      ownPids: new Set()
    })
    expect(ended).toEqual([])
  })

  it('ends nothing while the recorded server still runs', async () => {
    await writeSeenProcessRecord(dir, { serverPid: 1, recordedAt: 0, processes: [server] })
    const ended: number[] = []
    await endLeftoverJobProcesses({
      dataDir: dir,
      rows: async () => [{ ...row(1, 0, 'node.exe'), command: 'node.exe orcad-server.js' }, agent],
      end: (pid) => ended.push(pid),
      ownPids: new Set()
    })
    expect(ended).toEqual([])
    expect(readSeenProcessRecord(dir)).not.toBeNull()
  })

  it('reads the program from a command line', () => {
    expect(programPathOf('a.exe', '"C:\\Program Files\\a.exe" --x')).toBe(
      'C:\\Program Files\\a.exe'
    )
    expect(programPathOf('a.exe', 'C:\\t\\a.exe --x')).toBe('C:\\t\\a.exe')
    expect(programPathOf('a.exe', '')).toBe('a.exe')
  })
})
