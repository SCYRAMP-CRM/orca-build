// A small Postgres client, so the Accounts page needs no new dependency. It signs in with SCRAM only (the password is never
// sent) and, off this computer, only over TLS. Reads run in a read-only transaction, so the database itself refuses a write.
// Protocol: https://www.postgresql.org/docs/current/protocol.html
import { connect as connectTcp, isIP, type Socket } from 'node:net'
import { connect as connectTls } from 'node:tls'
import type { AccountsDatabaseLogin } from './accounts-page-settings'
import { signIn } from './postgres-scram'
import { parseDescription, parseRow, type PgColumn } from './postgres-row-types'
import {
  cString,
  int16,
  int32,
  isLoopback,
  message,
  PostgresReadError,
  reader,
  serverError,
  type Reader
} from './postgres-wire'

export { PostgresReadError } from './postgres-wire'

const SSL_REQUEST_CODE = 80877103
const PROTOCOL_3 = 196608

export type ReadQuery = (sql: string, params?: readonly (string | null)[]) => Promise<string[]>

/** One row with its columns by name, values typed the way the usual Postgres drivers give them (numbers, booleans, dates, JSON, arrays). */
export type PgRow = Record<string, unknown>

async function untilReady(
  read: Reader,
  onRow?: (body: Buffer) => void,
  onDescription?: (body: Buffer) => void
): Promise<void> {
  let failure: PostgresReadError | null = null
  for (;;) {
    const { type, body } = await read.next()
    if (type === 'Z') {
      if (failure) {
        throw failure
      }
      return
    }
    if (type === 'E') {
      failure = serverError(body)
    } else if (type === 'D') {
      onRow?.(body)
    } else if (type === 'T') {
      onDescription?.(body)
    }
  }
}

/** The first column of a row, as text. Queries here select one JSON value per row. */
function firstColumn(body: Buffer): string {
  const length = body.readInt32BE(2)
  return length < 0 ? '' : body.subarray(6, 6 + length).toString('utf8')
}

async function open(
  login: AccountsDatabaseLogin,
  track: (socket: Socket) => void
): Promise<{ socket: Socket; read: Reader }> {
  const plain = connectTcp({ host: login.host, port: login.port })
  track(plain)
  await new Promise<void>((resolve, reject) => {
    plain.once('connect', resolve)
    plain.once('error', () => reject(new PostgresReadError('unreachable')))
    plain.once('close', () => reject(new PostgresReadError('unreachable')))
  })
  // On this computer itself there is no TLS, unless an authority was named (then the link is checked against it).
  if (isLoopback(login.host) && !login.certificateAuthority) {
    return { socket: plain, read: reader(plain) }
  }
  plain.write(Buffer.concat([int32(8), int32(SSL_REQUEST_CODE)]))
  const answer = await new Promise<Buffer>((resolve, reject) => {
    plain.once('data', resolve)
    plain.once('close', () => reject(new PostgresReadError('closed')))
  })
  if (answer.length !== 1 || answer[0] !== 'S'.charCodeAt(0)) {
    throw new PostgresReadError('no-tls')
  }
  const secure = connectTls({
    socket: plain,
    // Without it an address given as a number is checked against "localhost".
    host: login.host,
    ...(isIP(login.host) ? {} : { servername: login.host }),
    // The older read-only lists keep Postgres' own sslmode=require (encrypted, certificate not checked unless an authority is
    // named). The projects page sets `verifyCertificate`: the certificate is always checked.
    ...(login.certificateAuthority
      ? { ca: login.certificateAuthority, rejectUnauthorized: true }
      : { rejectUnauthorized: login.verifyCertificate === true })
  })
  track(secure)
  await new Promise<void>((resolve, reject) => {
    secure.once('secureConnect', resolve)
    secure.once('error', () => reject(new PostgresReadError('tls')))
  })
  return { socket: secure, read: reader(secure) }
}

export type PostgresSession = {
  /** One statement with text parameters ($1, $2 ...; null is NULL); every column of every row, by name. */
  rows: (sql: string, params?: readonly (string | null)[]) => Promise<PgRow[]>
  /** One statement with text parameters ($1, $2 ...); the first column of each row, as text. */
  query: ReadQuery
  /** Several statements, no parameters (the simple protocol). Used for creating the tables. */
  exec: (sql: string) => Promise<void>
}

/**
 * Connects, runs `work` inside one transaction (`read only` unless `readOnly` is false), and disconnects. In a read-only
 * transaction the database itself refuses any write, whatever the statement. An error rolls the transaction back.
 */
export async function withPostgres<T>(
  login: AccountsDatabaseLogin,
  options: { readOnly: boolean; timeoutMs?: number },
  work: (session: PostgresSession) => Promise<T>
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 15_000
  const sockets: Socket[] = []
  const close = (): void => sockets.forEach((socket) => socket.destroy())
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    close()
  }, timeoutMs)
  let workFailure: { error: unknown } | null = null
  try {
    const { socket, read } = await open(login, (next) => {
      sockets.push(next)
      next.on('error', () => undefined)
    })
    const startup = Buffer.concat([
      int32(PROTOCOL_3),
      ...['user', login.user, 'database', login.database, 'client_encoding', 'UTF8'].map(cString),
      cString('application_name'),
      cString('orca-accounts'),
      Buffer.from([0])
    ])
    socket.write(Buffer.concat([int32(startup.length + 4), startup]))
    await signIn(socket, read, login)
    await untilReady(read)

    const send = (sql: string, params: readonly (string | null)[]): void => {
      const values = params.flatMap((param) => {
        if (param === null) {
          return [int32(-1)]
        }
        const value = Buffer.from(param, 'utf8')
        return [int32(value.length), value]
      })
      socket.write(
        Buffer.concat([
          message('P', cString(''), cString(sql), int16(0)),
          message(
            'B',
            cString(''),
            cString(''),
            int16(0),
            int16(params.length),
            ...values,
            int16(0)
          ),
          // Describe the unnamed portal first, so the server names the columns and their types.
          message('D', Buffer.from('P'), cString('')),
          message('E', cString(''), int32(0)),
          message('S')
        ])
      )
    }
    const query: ReadQuery = async (sql, params = []) => {
      send(sql, params)
      const rows: string[] = []
      await untilReady(read, (body) => rows.push(firstColumn(body)))
      return rows
    }
    const rows = async (sql: string, params: readonly (string | null)[] = []): Promise<PgRow[]> => {
      send(sql, params)
      let columns: PgColumn[] = []
      const out: PgRow[] = []
      await untilReady(
        read,
        (body) => out.push(parseRow(columns, body)),
        (body) => {
          columns = parseDescription(body)
        }
      )
      return out
    }
    const exec = async (sql: string): Promise<void> => {
      socket.write(message('Q', cString(sql)))
      await untilReady(read)
    }

    await query(options.readOnly ? 'begin transaction read only' : 'begin')
    let result: T
    try {
      result = await work({ query, rows, exec })
    } catch (error) {
      // An error from the work itself (a rule of ours, or the database's) is passed on as it is, after the rollback.
      workFailure = { error }
      await query('rollback').catch(() => undefined)
      throw error
    }
    await query('commit')
    socket.end(message('X'))
    return result
  } catch (error) {
    if (timedOut) {
      throw new PostgresReadError('timeout')
    }
    if (workFailure) {
      throw (workFailure as { error: unknown }).error
    }
    throw error instanceof PostgresReadError ? error : new PostgresReadError('protocol')
  } finally {
    clearTimeout(timer)
    close()
  }
}

/** The older lists: always a read-only transaction. */
export function withReadOnlyPostgres<T>(
  login: AccountsDatabaseLogin,
  work: (query: ReadQuery) => Promise<T>,
  timeoutMs = 15_000
): Promise<T> {
  return withPostgres(login, { readOnly: true, timeoutMs }, ({ query }) => work(query))
}
