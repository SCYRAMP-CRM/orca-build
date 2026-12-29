import { randomBytes } from 'node:crypto'
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'
import { MIGRATIONS, SCHEMA, SCHEMA_VERSION } from './schema.ts'

// oxlint-disable-next-line typescript/no-explicit-any -- a row as the database gives it; each reader names the columns it selected.
export type Row = Record<string, any>

/** The one SQLite file: prepared statements, one writer, one `change` row per write. */
export class Store {
  readonly db: DatabaseSync
  private readonly prepared = new Map<string, StatementSync>()
  private depth = 0

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(
      'pragma journal_mode = wal; pragma synchronous = normal; pragma cache_size = -65536; pragma busy_timeout = 5000;'
    )
    const version = this.db.prepare('pragma user_version').get() as Row
    if (version.user_version === 0) {
      this.write(() => {
        this.db.exec(SCHEMA)
        this.db.exec(`pragma user_version = ${SCHEMA_VERSION}`)
      })
    } else if (version.user_version > SCHEMA_VERSION) {
      this.db.close()
      throw new Error('This tree was written by a newer version of Orca.')
    } else if (version.user_version < SCHEMA_VERSION) {
      // Only adds: nothing that is in the tree is changed or removed.
      this.write(() => {
        for (let next = Number(version.user_version) + 1; next <= SCHEMA_VERSION; next += 1) {
          this.db.exec(MIGRATIONS[next] ?? '')
        }
        this.db.exec(`pragma user_version = ${SCHEMA_VERSION}`)
      })
    }
  }

  private statement(sql: string): StatementSync {
    let found = this.prepared.get(sql)
    if (!found) {
      found = this.db.prepare(sql)
      this.prepared.set(sql, found)
    }
    return found
  }

  all(sql: string, ...args: SQLInputValue[]): Row[] {
    return this.statement(sql).all(...args) as Row[]
  }

  get(sql: string, ...args: SQLInputValue[]): Row | undefined {
    return this.statement(sql).get(...args) as Row | undefined
  }

  run(sql: string, ...args: SQLInputValue[]): number {
    return Number(this.statement(sql).run(...args).lastInsertRowid)
  }

  /** How many rows were ever written through this connection. */
  written(): number {
    return this.get('select total_changes() c')!.c
  }

  /** All or nothing. A write inside a write joins the outer one. */
  write<T>(work: () => T): T {
    if (this.depth > 0) {
      return work()
    }
    this.db.exec('begin immediate')
    this.depth++
    try {
      const out = work()
      this.db.exec('commit')
      return out
    } catch (error) {
      this.db.exec('rollback')
      throw error
    } finally {
      this.depth--
    }
  }

  close(): void {
    this.prepared.clear()
    this.db.close()
  }
}

/** Sorted by time of making, never used again. */
export function newUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36).padStart(9, '0')}${randomBytes(6).toString('hex')}`
}

export const iso = (ms: number): string => new Date(ms).toISOString()
export const isoOrNull = (ms: number | null | undefined): string | null =>
  ms === null || ms === undefined ? null : iso(ms)
