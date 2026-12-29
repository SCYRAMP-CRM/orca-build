import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import type { Numbers } from './apply-plan.ts'

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** One worker for one tree. Returns the release, or null while another one lives; the mark of a dead one is taken over. */
export function onlyOne(folder: string): (() => void) | null {
  const dir = join(folder, 'worker')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'running')
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const handle = openSync(file, 'wx')
      writeSync(handle, String(process.pid))
      closeSync(handle)
      return () => rmSync(file, { force: true })
    } catch {
      const pid = Number(readFileSync(file, 'utf8'))
      if (pid && pid !== process.pid && alive(pid)) {
        return null
      }
      rmSync(file, { force: true })
    }
  }
  return null
}

/** A file named `stop` in the worker's folder ends the run before the next step and keeps the worker still until it is taken away. */
export const stopWanted = (folder: string): boolean => existsSync(join(folder, 'worker', 'stop'))
export const askToStop = (folder: string): void => {
  mkdirSync(join(folder, 'worker'), { recursive: true })
  writeFileSync(join(folder, 'worker', 'stop'), '')
}
export const allowAgain = (folder: string): void =>
  rmSync(join(folder, 'worker', 'stop'), { force: true })

const LOG_LIMIT = 512 * 1024
/** Numbers, never a name or a sentence out of a source. */
export function log(folder: string, what: string, numbers: Numbers = {}): void {
  const file = join(folder, 'worker', 'log.txt')
  if (existsSync(file) && statSync(file).size > LOG_LIMIT) {
    writeFileSync(file, readFileSync(file, 'utf8').slice(-LOG_LIMIT / 2))
  }
  const list = Object.entries(numbers).map(([name, value]) => `${name}=${value}`)
  appendFileSync(
    file,
    `${new Date().toISOString()} ${what}${list.length > 0 ? ` ${list.join(' ')}` : ''}\n`
  )
}
