// The second database of the Databases tab: the owner adds it on the page (a name, a server name, a port and, if they like, a web
// address). It is kept sealed in Orca's data folder. The server and port are never sent back to the page; the web address is, so the
// owner's own browser can open it. A ping only checks that the port of the saved host answers: it signs in to nothing, reads
// nothing and never sends a web request to the saved address (a page-set address must not make this server fetch anything).
import { connect as connectTcp } from 'node:net'
import type {
  SecondDatabaseBody,
  SecondDatabaseState
} from '../../shared/accounts-tabs/accounts-databases'
import { invalid } from '../accounts-projects/errors'
import type { LocalFiles } from '../accounts-projects/local-files'

const FILE = 'second-database'
const HOST = /^[A-Za-z0-9.-]{1,253}$|^[0-9A-Fa-f:]{2,45}$/
export const PING_TIMEOUT_MS = 5000

export type SecondDatabase = { name: string; host: string; port: number; url: string | null }

export function validateSecond(raw: unknown): SecondDatabase {
  const body = (raw ?? {}) as Partial<SecondDatabaseBody>
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (name.length < 1 || name.length > 60 || [...name].some((c) => c.charCodeAt(0) < 32)) {
    throw invalid('Give it a name of 1 to 60 characters.', 'name')
  }
  const host = typeof body.host === 'string' ? body.host.trim() : ''
  if (!HOST.test(host)) {
    throw invalid(
      'The server name looks wrong. Use the name or number only, without http:// or a port.',
      'host'
    )
  }
  const port = Number(body.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw invalid('The port must be a number from 1 to 65535.', 'port')
  }
  let url: string | null = null
  if (typeof body.url === 'string' && body.url.trim() !== '') {
    try {
      const parsed = new URL(body.url.trim())
      if (
        !/^https?:$/.test(parsed.protocol) ||
        parsed.username !== '' ||
        parsed.password !== '' ||
        body.url.length > 500
      ) {
        throw new Error('no')
      }
      url = parsed.toString()
    } catch {
      throw invalid(
        'The link must be a plain web address starting with http:// or https://, with no login in it.',
        'url'
      )
    }
  }
  return { name, host, port, url }
}

export function createSecondDatabase(files: LocalFiles) {
  return {
    async load(): Promise<SecondDatabase | null> {
      return files.loadSealed<SecondDatabase>(FILE)
    },
    async save(raw: unknown): Promise<SecondDatabase> {
      const value = validateSecond(raw)
      await files.saveSealed(FILE, value)
      return value
    },
    forget(): Promise<void> {
      return files.forgetSealed(FILE)
    },
    async state(): Promise<SecondDatabaseState> {
      const found = await this.load()
      return found
        ? { saved: true, name: found.name, port: found.port, link: found.url }
        : { saved: false, name: null, port: null, link: null }
    }
  }
}

export const tcpAnswers = (host: string, port: number, timeoutMs: number): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    const socket = connectTcp({ host, port })
    const done = (ok: boolean): void => {
      socket.destroy()
      if (ok) {
        resolve()
      } else {
        reject(new Error('no answer'))
      }
    }
    socket.setTimeout(timeoutMs, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
