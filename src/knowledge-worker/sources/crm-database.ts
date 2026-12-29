import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { safeRecord } from '../safe-text.ts'
import type { Entry, Loose } from '../types.ts'
import { CONTACT_FIELD, HOME_FIELD, LINK_ONLY, NEVER_READ, PERSON_TYPES } from './crm-types.ts'

// The CRM through its own read-only role, which sees only the listed fields of the logged tables and the change log. One connection, one
// read-only session with short statements, small pages with a pause between them. The sign-in is read from its file when a run starts; it is
// in this function's memory only, and no error of the driver is passed on with it.

type Sql = {
  unsafe: (text: string, values?: unknown[]) => Promise<Record<string, unknown>[]>
  end: (options?: { timeout: number }) => Promise<void>
}
export type DatabaseSettings = {
  /** The file with PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD and PGSSLROOTCERT. */
  signIn: string
  /** The folder of the `postgres` package. */
  driver: string
  schema: string
  page?: number
  /** The database is shared with everybody at work: never more records than this in a minute. */
  rowsAMinute?: number
  /** A page that takes longer than this is slow; two slow ones in a row end the reading until the next run. */
  slowMs?: number
}

export class CrmIsSlow extends Error {}

function signInFrom(file: string): Record<string, string> {
  const lines = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((line) => /^PG\w+=/.test(line))
  return Object.fromEntries(
    lines.map((line) => [
      line.slice(0, line.indexOf('=')),
      line.slice(line.indexOf('=') + 1).trim()
    ])
  )
}

/** What went wrong, without anything the driver knows about the connection. */
const plain = (error: unknown, doing: string): Error =>
  new Error(`${doing}: ${String((error as { code?: unknown })?.code ?? 'failed')}`)

const quoted = (name: string): string => `"${name.replaceAll('"', '')}"`

const mayRead = (type: string, column: string): boolean =>
  !NEVER_READ.test(column) &&
  !CONTACT_FIELD.test(column) &&
  !(PERSON_TYPES.has(type) && HOME_FIELD.test(column)) &&
  !LINK_ONLY[type]?.includes(column)

/** A record or a part of one, cleaned: the fields that may be read, without the ones the log only calls hidden. */
export const keepFields = (
  type: string,
  fields: Record<string, unknown>
): Record<string, unknown> =>
  safeRecord(
    Object.fromEntries(
      Object.entries(fields).filter(([name, value]) => mayRead(type, name) && value !== 'hidden')
    )
  ) as Record<string, unknown>

export function toEntry(type: string, row: Record<string, unknown>): Entry {
  const fields = JSON.parse(JSON.stringify(row)) as Record<string, unknown>
  const changed = fields.updated_at ?? fields.created_at
  return {
    type,
    id: String(fields.id),
    changed: typeof changed === 'string' ? changed : null,
    record: keepFields(type, fields)
  }
}

export type LogPage = {
  rows: Record<string, Loose>[]
  last: number
  more: boolean
  waiting: boolean
  missed: number
}
type From = { type: string; after: string | null }

/** The CRM database for one run. */
export class CrmDatabase {
  private readonly sql: Sql
  private readonly settings: DatabaseSettings
  private readonly fields: Map<string, string[]>
  private slow = 0

  private constructor(sql: Sql, settings: DatabaseSettings, fields: Map<string, string[]>) {
    this.sql = sql
    this.settings = settings
    this.fields = fields
  }

  static async open(settings: DatabaseSettings): Promise<CrmDatabase> {
    try {
      const { default: postgres } = (await import(
        pathToFileURL(`${settings.driver}/src/index.js`).href
      )) as {
        default: (options: object) => Sql
      }
      const at = signInFrom(settings.signIn)
      const sql = postgres({
        host: at.PGHOST,
        port: Number(at.PGPORT),
        database: at.PGDATABASE,
        username: at.PGUSER,
        password: at.PGPASSWORD ?? '',
        ssl: at.PGSSLROOTCERT ? { ca: readFileSync(at.PGSSLROOTCERT, 'utf8') } : false,
        max: 1,
        prepare: false,
        idle_timeout: 60,
        connect_timeout: 15,
        onnotice: () => {},
        connection: {
          application_name: 'knowledge-worker',
          default_transaction_read_only: 'on',
          statement_timeout: '15000',
          lock_timeout: '1000'
        }
      })
      const [mode] = await sql.unsafe('show default_transaction_read_only')
      if (mode?.default_transaction_read_only !== 'on') {
        await sql.end({ timeout: 2 })
        throw Object.assign(new Error('mode'), { code: 'the session was not read only' })
      }
      const list = await sql.unsafe(
        `select record_type, fields from ${quoted(settings.schema)}.change_log_list where fields is not null`
      )
      return new CrmDatabase(
        sql,
        settings,
        new Map(list.map((row) => [String(row.record_type), row.fields as string[]]))
      )
    } catch (error) {
      throw plain(error, 'CRM database')
    }
  }

  close(): Promise<void> {
    return this.sql.end({ timeout: 5 })
  }

  private async ask(
    doing: string,
    text: string,
    values: unknown[] = []
  ): Promise<Record<string, unknown>[]> {
    const began = Date.now()
    const rows = await this.sql.unsafe(text, values).catch((error: unknown) => {
      throw plain(error, doing)
    })
    const took = Date.now() - began
    this.slow = took > (this.settings.slowMs ?? 3000) ? this.slow + 1 : 0
    if (this.slow > 1) {
      throw new CrmIsSlow('The CRM database is slow right now; reading goes on at the next run.')
    }
    return rows
  }

  private table(type: string): { from: string; columns: string } | null {
    const columns = (this.fields.get(type) ?? []).filter(
      (name) => name === 'id' || mayRead(type, name)
    )
    return columns.includes('id')
      ? {
          from: `${quoted(this.settings.schema)}.${quoted(type)}`,
          columns: columns.map(quoted).join(',')
        }
      : null
  }

  /** The changes after a number, by the CRM's own function: it stops before a save that has not ended. */
  async log(after: number, limit = 1000): Promise<LogPage> {
    const [row] = await this.ask(
      'change log',
      `select ${quoted(this.settings.schema)}.change_log_read($1::bigint, $2::int) as page`,
      [after, limit]
    )
    return row!.page as LogPage
  }

  /** Every record of the given types, page by page along the table's own key. `from` lets a broken-off reading go on. */
  async read(
    types: readonly string[],
    from: From | null,
    onPage: (type: string, entries: Entry[], after: string | null) => Promise<void>
  ): Promise<void> {
    const { page = 250, rowsAMinute = 3000 } = this.settings
    for (const type of types.slice(from ? Math.max(0, types.indexOf(from.type)) : 0)) {
      const table = this.table(type)
      let after = from?.type === type ? from.after : null
      while (table) {
        const began = Date.now()
        const rows = await this.ask(
          type,
          `select ${table.columns} from ${table.from} ${after === null ? '' : 'where id > $1'} order by id limit ${page}`,
          after === null ? [] : [after]
        )
        after = rows.length === page ? String(rows.at(-1)!.id) : null
        await onPage(
          type,
          rows.map((row) => toEntry(type, row)),
          after
        )
        await pause((rows.length / rowsAMinute) * 60_000 - (Date.now() - began))
        if (after === null) {
          break
        }
      }
    }
  }

  async some(type: string, ids: string[]): Promise<Entry[]> {
    const table = this.table(type)
    const found: Entry[] = []
    for (let i = 0; table && i < ids.length; i += 100) {
      const rows = await this.ask(
        type,
        `select ${table.columns} from ${table.from} where id::text = any($1)`,
        [ids.slice(i, i + 100)]
      )
      found.push(...rows.map((row) => toEntry(type, row)))
      await pause(500)
    }
    return found
  }

  /** Every id that exists; null for a type that cannot be read. */
  async ids(type: string): Promise<string[] | null> {
    const table = this.table(type)
    if (!table) {
      return null
    }
    const ids: string[] = []
    for (let after: string | null = null; ;) {
      const rows = await this.ask(
        type,
        `select id from ${table.from} ${after === null ? '' : 'where id > $1'} order by id limit 2000`,
        after === null ? [] : [after]
      )
      ids.push(...rows.map((row) => String(row.id)))
      if (rows.length < 2000) {
        return ids
      }
      after = ids.at(-1)!
      await pause(1000)
    }
  }
}

const pause = (ms: number): Promise<void> =>
  new Promise((resume) => setTimeout(resume, Math.max(100, ms)))
