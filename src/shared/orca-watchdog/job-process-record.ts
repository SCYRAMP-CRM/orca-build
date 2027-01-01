// The programs the server's jobs have running. A server that dies leaves them running; before a job
// carries on they are ended, so no step runs twice. Only what is recorded here is ever ended, with
// its own later children. Recorded is what hangs below the server: a program a chat set loose, one
// whose parent has ended, is left running as it is today. The terminal daemon and its terminals are
// never recorded. The memory guard's list is not read: it holds the loose programs too.

import { readFileSync, rmSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type ProcessRow = {
  pid: number
  ppid: number
  /** Unix milliseconds; null when the system would not say, and then the process is left alone. */
  startedAtMs: number | null
  path: string
  command: string
}

export type JobProcess = { pid: number; startedAtMs: number; path: string }

export type JobProcessRecord = {
  serverPid: number
  recordedAt: number
  processes: JobProcess[]
}

/** The server's own look at what is below it. */
const SEEN_FILE = 'server-processes.json'
/** Systems round a start time differently between two ways of asking. */
const START_TOLERANCE_MS = 2_000
/** Another Orca's server, a terminal daemon, or the watchdog, with everything below it. */
const PROTECTED_COMMAND =
  /orcad-server\.js|daemon-entry\.js|orca-watchdog|browser-update|update-build\.ps1|windows-build-update|orca-win\.ps1|Start-Orca-Part/i

function childrenByParent(rows: readonly ProcessRow[]): Map<number, ProcessRow[]> {
  const children = new Map<number, ProcessRow[]>()
  for (const row of rows) {
    const list = children.get(row.ppid)
    if (list) {
      list.push(row)
    } else {
      children.set(row.ppid, [row])
    }
  }
  return children
}

/** A child cannot be older than its parent: an older one is a stranger under a reused id. */
function descendantsOf(roots: readonly JobProcess[], rows: readonly ProcessRow[]): JobProcess[] {
  const children = childrenByParent(rows)
  const found: JobProcess[] = []
  const visited = new Set<number>(roots.map((root) => root.pid))
  const queue = [...roots]
  for (let parent = queue.shift(); parent; parent = queue.shift()) {
    for (const child of children.get(parent.pid) ?? []) {
      if (
        visited.has(child.pid) ||
        child.startedAtMs === null ||
        child.startedAtMs < parent.startedAtMs - START_TOLERANCE_MS ||
        PROTECTED_COMMAND.test(child.command)
      ) {
        continue
      }
      visited.add(child.pid)
      const entry = { pid: child.pid, startedAtMs: child.startedAtMs, path: child.path }
      found.push(entry)
      queue.push(entry)
    }
  }
  return found
}

/** What the running server records: everything below it that is its own jobs'. */
export function jobProcessesOf(server: JobProcess, rows: readonly ProcessRow[]): JobProcess[] {
  return descendantsOf([server], rows)
}

/** One rule for every way of listing processes, so a record from one matches a look from another. */
export function programPathOf(name: string, command: string): string {
  const match = /^\s*(?:"([^"]+)"|(\S+))/.exec(command)
  return match?.[1] ?? match?.[2] ?? name
}

/** One source says the full program file, the other the first word of the command line. */
function fileNameOf(path: string): string {
  return path
    .slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1)
    .toLowerCase()
    .replace(/\.exe$/, '')
}

export function isSameProcess(entry: JobProcess, row: ProcessRow): boolean {
  return (
    row.pid === entry.pid &&
    row.startedAtMs !== null &&
    Math.abs(row.startedAtMs - entry.startedAtMs) <= START_TOLERANCE_MS &&
    fileNameOf(row.path) === fileNameOf(entry.path)
  )
}

/** The recorded programs still running, and what they started since, deepest first. */
export function leftoverJobProcesses(
  record: JobProcessRecord,
  rows: readonly ProcessRow[],
  ownPids: ReadonlySet<number>
): JobProcess[] {
  const alive = record.processes.filter((entry) =>
    rows.some((row) => isSameProcess(entry, row) && !PROTECTED_COMMAND.test(row.command))
  )
  const all = [...alive, ...descendantsOf(alive, rows)]
  return all.filter((entry) => !ownPids.has(entry.pid)).toReversed()
}

export function readSeenProcessRecord(dataDir: string): JobProcessRecord | null {
  try {
    const value: JobProcessRecord | null = JSON.parse(
      readFileSync(join(dataDir, SEEN_FILE), 'utf8')
    )
    return typeof value?.serverPid === 'number' && Array.isArray(value.processes) ? value : null
  } catch {
    return null
  }
}

export async function writeSeenProcessRecord(
  dataDir: string,
  record: JobProcessRecord
): Promise<void> {
  const path = join(dataDir, SEEN_FILE)
  const temporary = `${path}.${process.pid}.tmp`
  await mkdir(dataDir, { recursive: true })
  await writeFile(temporary, JSON.stringify(record), { mode: 0o600 })
  await rename(temporary, path)
}

/** Only the record that was acted on: a new server may already have written its own. */
function clearRecord(dataDir: string, serverPid: number): void {
  try {
    if (readSeenProcessRecord(dataDir)?.serverPid === serverPid) {
      rmSync(join(dataDir, SEEN_FILE), { force: true })
    }
  } catch {}
}

/** Ends what a server that is gone left behind; leaves a record while its server still runs. */
export async function endLeftoverJobProcesses(deps: {
  dataDir: string
  rows: () => Promise<readonly ProcessRow[]>
  end: (pid: number) => void
  ownPids: ReadonlySet<number>
}): Promise<string[]> {
  // Read before anything is awaited: a new server must not replace what is ended here.
  const record = readSeenProcessRecord(deps.dataDir)
  if (!record || deps.ownPids.has(record.serverPid)) {
    return []
  }
  const rows = await deps.rows()
  if (rows.some((row) => row.pid === record.serverPid && /orcad-server\.js/i.test(row.command))) {
    return []
  }
  const ended: string[] = []
  for (const entry of leftoverJobProcesses(record, rows, deps.ownPids)) {
    try {
      deps.end(entry.pid)
      ended.push(`${entry.path} (${entry.pid})`)
    } catch {
      // Gone between the look and the end, or not ours to end.
    }
  }
  clearRecord(deps.dataDir, record.serverPid)
  return ended
}
