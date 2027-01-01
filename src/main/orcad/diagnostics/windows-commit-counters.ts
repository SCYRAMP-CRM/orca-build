// Windows refuses memory when its commit limit is reached, however much RAM is free, and Node can
// read neither figure. typeperf ships with Windows, costs about 4 MB, and is started while memory is
// still plentiful, so it keeps reporting when nothing new could start.

import type { ChildProcess } from 'node:child_process'
import { basename, join } from 'node:path'
import process from 'node:process'
import { spawnProcess } from '@orca/process-host'

export type CommitReading = {
  committedBytes: number
  limitBytes: number
  /** This process's private bytes; null when Windows does not report it. */
  privateBytes: number | null
}

const RESTART_MS = 60_000
/** Starts that ended without ever giving a reading: the counters are not there (e.g. localized). */
const MAX_BARREN_STARTS = 3

/** One CSV line: time, committed, limit and private bytes. Null for the header and anything else. */
export function parseCommitCounterLine(line: string): CommitReading | null {
  const fields = line.match(/"[^"]*"/g)?.map((field) => Number(field.slice(1, -1)))
  if (!fields || fields.length < 3) {
    return null
  }
  const [, committedBytes, limitBytes, privateBytes] = fields
  if (!(committedBytes > 0) || !(limitBytes > 0)) {
    return null
  }
  return { committedBytes, limitBytes, privateBytes: privateBytes > 0 ? privateBytes : null }
}

function spawnTypeperf(intervalSeconds: number): ChildProcess {
  const self = `${basename(process.execPath, '.exe')}:${process.pid}`
  return spawnProcess({
    program: join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'typeperf.exe'),
    args: [
      '\\Memory\\Committed Bytes',
      '\\Memory\\Commit Limit',
      `\\Process V2(${self})\\Private Bytes`,
      '-si',
      String(intervalSeconds)
    ],
    stdio: ['ignore', 'pipe', 'ignore']
  })
}

/** Reports commit every `intervalSeconds`; returns a stop function. */
export function watchWindowsCommit(
  onReading: (reading: CommitReading) => void,
  intervalSeconds = 10,
  start: (intervalSeconds: number) => ChildProcess = spawnTypeperf
): () => void {
  let child: ChildProcess | undefined
  let restart: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let everRead = false
  let barrenStarts = 0

  const startAgain = (): void => {
    child = undefined
    if (stopped || restart) {
      return
    }
    if (!everRead && ++barrenStarts >= MAX_BARREN_STARTS) {
      console.warn('[memory] Windows commit counters are unavailable; commit is not watched')
      return
    }
    restart = setTimeout(() => {
      restart = undefined
      run()
    }, RESTART_MS)
    restart.unref?.()
  }

  const run = (): void => {
    try {
      const started = start(intervalSeconds)
      child = started
      let pending = ''
      started.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
        const lines = (pending + chunk).split('\n')
        pending = lines.pop() ?? ''
        for (const line of lines) {
          const reading = parseCommitCounterLine(line)
          if (reading) {
            everRead = true
            onReading(reading)
          }
        }
      })
      started.once('error', startAgain)
      started.once('exit', startAgain)
      // Watching must never keep the server running.
      started.unref()
      if (
        started.stdout &&
        'unref' in started.stdout &&
        typeof started.stdout.unref === 'function'
      ) {
        started.stdout.unref()
      }
    } catch {
      // Starting a process can itself fail when memory is short.
      startAgain()
    }
  }

  run()
  return () => {
    stopped = true
    clearTimeout(restart)
    child?.kill()
  }
}
