import type { Caller, Core } from './core.ts'
import { entryOf, hasNode, put, remove, type Why } from './entry-put.ts'
import { KnowledgeFault, badRequest } from './fault.ts'
import { putJob } from './jobs.ts'
import { iso, isoOrNull, type Row } from './store.ts'
import { clamp } from './tree-reads.ts'

export type LogRow = {
  n: number
  at: string
  who: string | null
  type: string
  /** Null with `was: { all_rows: true }` when a whole table was emptied at once. */
  id: string | null
  what: 'added' | 'changed' | 'removed'
  was: Row | null
  now: Row | null
}

const HIDDEN = 'hidden'
const TYPE = /^[a-z][a-z0-9_]{0,60}$/
const MOST_ROWS = 2000
/** A list of ids that would take away more than this is more likely a broken list than a true one. */
const MOST_GONE = 0.3
const FEW = 20

export function state(core: Core, params: { source: string }) {
  const row = core.store.get('select * from source_state where source=?', params.source)
  const counts = core.store.all(
    'select type, count(*) c from entry where source=? and gone=0 group by type',
    params.source
  )
  return {
    lastN: row?.last_n ?? 0,
    lastRun: isoOrNull(row?.last_run),
    counts: Object.fromEntries(counts.map((one) => [one.type, one.c]))
  }
}

export function log(
  core: Core,
  caller: Caller,
  params: { source: string; rows: LogRow[]; lastN: number }
) {
  const rows = listOf(params.rows)
  return core.change(caller, { what: 'entries.log' }, (n, at) => {
    let applied = 0
    const need = new Map<string, { type: string; id: string }>()
    const compare = new Set<string>()
    for (const row of [...rows].sort((a, b) => a.n - b.n)) {
      const seen = core.store.get(
        'select 1 from log_seen where source=? and log_n=?',
        params.source,
        row.n
      )
      if (seen) {
        continue
      }
      core.store.run('insert into log_seen(source, log_n) values (?,?)', params.source, row.n)
      applied++
      if (row.id === null) {
        compare.add(typeOf(row.type))
        continue
      }
      const key = `${row.type}:${row.id}`
      if (applyRow(core, caller, params.source, row, n, at)) {
        need.delete(key)
      } else {
        need.set(key, { type: row.type, id: String(row.id) })
      }
    }
    ran(core, params.source, at, Number(params.lastN) || 0)
    return { applied, need: [...need.values()], compare: [...compare] }
  })
}

/** False means the copy does not have this record and the log row alone cannot make it. */
function applyRow(
  core: Core,
  caller: Caller,
  source: string,
  row: LogRow,
  n: number,
  at: number
): boolean {
  const why: Why = { at: row.at, who: row.who, log: row.n, first: false }
  const id = String(row.id)
  const old = entryOf(core, source, typeOf(row.type), id)
  if (row.what === 'removed') {
    if (old && old.gone === 0) {
      remove(core, old, why, at)
    }
    return true
  }
  if (!old && row.what !== 'added') {
    return false
  }
  const all = Object.entries(row.now ?? {})
  const now = all.filter(([, value]) => value !== HIDDEN && !isLong(value))
  const record = { ...(old ? JSON.parse(old.json) : {}), ...Object.fromEntries(now) }
  put(core, caller, source, row.type, { id, changed: row.at, record }, why, n, at)
  return !all.some(([, value]) => isLong(value))
}

/** The log keeps only the beginning of a very long text; the record itself has all of it. */
const isLong = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && (value as Row).long === true && 'md5' in value

function typeOf(type: unknown): string {
  if (typeof type !== 'string' || !TYPE.test(type)) {
    throw badRequest('Unknown type of record.')
  }
  return type
}

function listOf<T>(rows: T[]): T[] {
  if (!Array.isArray(rows) || rows.length > MOST_ROWS) {
    throw badRequest(`At most ${MOST_ROWS} rows a call.`)
  }
  return rows
}

function ran(core: Core, source: string, at: number, lastN: number): void {
  core.store.run(
    `insert into source_state(source, last_n, last_run) values (?,?,?)
     on conflict(source) do update set last_n=max(last_n, excluded.last_n), last_run=excluded.last_run`,
    source,
    lastN,
    at
  )
}

type PutParams = {
  source: string
  type: string
  rows: { id: string; changed: string | null; title?: string; text?: string; json: Row }[]
  from: 'log' | 'compare' | 'first'
}
const BATCH = 40

export function putMany(core: Core, caller: Caller, params: PutParams) {
  const rows = listOf(params.rows)
  const type = typeOf(params.type)
  const first = params.from === 'first'
  return core.change(caller, { what: 'entries.put' }, (n, at) => {
    const out = { added: 0, changed: 0, same: 0, factsOld: 0 }
    const why: Why = { at: iso(at), who: null, log: null, first }
    const loose: { type: string; id: string }[] = []
    for (const { id, changed, title, text, json } of rows) {
      const record = typeof json === 'string' ? JSON.parse(json) : json
      const rid = String(id)
      out[
        put(
          core,
          caller,
          params.source,
          type,
          { id: rid, changed, record, title, text },
          why,
          n,
          at
        )
      ]++
      if (first && !hasNode(core, type, rid)) {
        loose.push({ type, id: rid })
      }
    }
    for (let i = 0; i < loose.length; i += BATCH) {
      const entries = loose.slice(i, i + BATCH)
      const text = `First sorting of ${entries.length} ${type}`
      putJob(core, { kind: 'link', key: `first:${type}:${entries[0]!.id}`, entries, text, rank: 1 })
    }
    out.factsOld = core.store.get('select count(*) c from fact where old=1 and until_n is null')!.c
    ran(core, params.source, at, 0)
    return out
  })
}

export function ids(
  core: Core,
  caller: Caller,
  params: { source: string; type: string; ids: string[]; sure?: boolean }
) {
  const type = typeOf(params.type)
  if (!Array.isArray(params.ids)) {
    throw badRequest('ids must be a list.')
  }
  const there = new Set(params.ids.map(String))
  const have = core.store.all(
    'select id, rid, source, type from entry where source=? and type=? and gone=0',
    params.source,
    type
  )
  const gone = have.filter((row) => !there.has(row.rid))
  if (!params.sure && gone.length > FEW && gone.length > have.length * MOST_GONE) {
    throw new KnowledgeFault(
      'conflict',
      `This list would take away ${gone.length} of ${have.length}. Send sure: true if it is right.`
    )
  }
  return core.change(caller, { what: 'entries.ids' }, (_, at) => {
    for (const row of gone) {
      remove(core, row, { at: iso(at), who: null, log: null, first: false }, at)
    }
    const known = new Set(have.map((row) => row.rid))
    return { removed: gone.length, unknown: [...there].filter((id) => !known.has(id)) }
  })
}

export function changes(core: Core, params: { after?: number; limit?: number }) {
  const limit = clamp(params.limit, 1, 2000, 500)
  const rows = core.store.all(
    'select n, type, rid id, field, was, now, at, who from entry_change where n>? order by n limit ?',
    Number(params.after ?? 0),
    limit
  )
  return { rows, next: rows.length === limit ? rows.at(-1)!.n : null }
}
