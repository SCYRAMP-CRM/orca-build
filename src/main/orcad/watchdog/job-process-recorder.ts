// The server writes down, every few seconds, what its jobs have running: if it dies, those programs
// go on, and the next start must know them to end them before the jobs carry on.

import {
  jobProcessesOf,
  writeSeenProcessRecord,
  type JobProcess,
  type ProcessRow
} from '../../../shared/orca-watchdog/job-process-record'

export const JOB_PROCESS_RECORD_EVERY_MS = 5_000
/** While nothing changes the looks draw apart, further when the jobs have nothing running. */
const UNCHANGED_RUNNING_AT_MOST_MS = 15_000
const UNCHANGED_IDLE_AT_MOST_MS = 60_000

export function startJobProcessRecorder(deps: {
  dataDir: string
  server: JobProcess
  rows: () => Promise<readonly ProcessRow[]>
  everyMs?: number
}): { look: () => Promise<void>; wake: () => void; stop: () => void } {
  const every = deps.everyMs ?? JOB_PROCESS_RECORD_EVERY_MS
  let looking = false
  let stopped = false
  let written: string | null = null
  let running = 0
  let waitMs = every
  let timer: ReturnType<typeof setTimeout> | null = null
  const look = async (): Promise<void> => {
    if (looking || stopped) {
      return
    }
    looking = true
    try {
      const rows = await deps.rows()
      // A table without this process is a failed read: keep what was last known.
      if (!stopped && rows.some((row) => row.pid === deps.server.pid)) {
        const processes = jobProcessesOf(deps.server, rows)
        const text = JSON.stringify(processes)
        running = processes.length
        if (text === written) {
          const atMost = running > 0 ? UNCHANGED_RUNNING_AT_MOST_MS : UNCHANGED_IDLE_AT_MOST_MS
          waitMs = Math.min(waitMs * 2, atMost)
        } else {
          await writeSeenProcessRecord(deps.dataDir, {
            serverPid: deps.server.pid,
            recordedAt: Date.now(),
            processes
          })
          written = text
          waitMs = every
        }
      }
    } catch (error) {
      console.warn('[orca-watchdog] could not record the jobs’ programs', error)
    } finally {
      looking = false
    }
  }
  const cancel = (): void => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
  }
  const arm = (): void => {
    cancel()
    if (stopped) {
      return
    }
    timer = setTimeout(() => void look().then(arm), waitMs)
    timer.unref?.()
  }
  arm()
  return {
    look,
    // A chat's program was started: what it starts in turn is soon recorded.
    wake: () => {
      waitMs = every
      arm()
    },
    // Called when a stop is asked for: what the agents had running then is what stays recorded, also
    // once they have exited and left it behind.
    stop: () => {
      stopped = true
      cancel()
    }
  }
}
