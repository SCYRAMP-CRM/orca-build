import { createHash } from 'node:crypto'
import { putAttach } from './attach.ts'
import { cleanRecord } from './clean.ts'
import type { Caller, Core } from './core.ts'
import { dropDoc, putDoc } from './docs.ts'
import { touch } from './facts.ts'
import { putJob } from './jobs.ts'
import { measure } from './records.ts'
import type { Row } from './store.ts'

export type Why = { at: string; who: string | null; log: number | null; first: boolean }
type Put = 'added' | 'changed' | 'same'

export const entryOf = (core: Core, source: string, type: string, rid: string): Row | undefined =>
  core.store.get('select * from entry where source=? and type=? and rid=?', source, type, rid)

type Incoming = { id: string; changed: string | null; record: Row; title?: string; text?: string }

export function put(
  core: Core,
  caller: Caller,
  source: string,
  type: string,
  row: Incoming,
  why: Why,
  n: number,
  at: number
): Put {
  const record = cleanRecord(row.record) as Row
  const json = JSON.stringify(record, Object.keys(record).sort().concat(innerKeys(record)))
  const hash = createHash('sha1').update(json).digest('hex')
  const old = entryOf(core, source, type, row.id)
  if (old && old.hash === hash && old.gone === 0) {
    return 'same'
  }
  const m = measure(
    type,
    record,
    row.title && core.text(row.title, 'title', 2000),
    row.text && core.text(row.text, 'text', 200_000)
  )
  const values = [row.changed, hash, m.title, m.text, json, m.day, m.cents, m.flow, m.unit, m.off]
  let id = old?.id as number
  if (old) {
    core.store.run(
      'update entry set changed=?, hash=?, title=?, text=?, json=?, day=?, cents=?, flow=?, unit=?, off=?, gone=0 where id=?',
      ...values,
      id
    )
    fields(core, source, type, row.id, JSON.parse(old.json), record, why)
  } else {
    id = core.store.run(
      'insert into entry(changed, hash, title, text, json, day, cents, flow, unit, off, source, type, rid) values (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ...values,
      source,
      type,
      row.id
    )
    if (!why.first) {
      say(core, source, type, row.id, 'record', null, 'added', why)
    }
  }
  putDoc(core, 'record', id, null, m.title, m.text)
  if (old) {
    outdated(core, type, row.id, at, m.title)
  }
  if (
    !hasNode(core, type, row.id) &&
    !linkByIds(core, caller, type, row.id, record, m.title, n, at)
  ) {
    if (!why.first) {
      putJob(core, {
        kind: 'link',
        key: `link:${type}:${row.id}`,
        entries: [{ type, id: row.id }],
        text: `Find where this belongs: ${m.title}`
      })
    }
  }
  return old ? 'changed' : 'added'
}

/** JSON.stringify with a key list also filters inner objects, so their keys must be in the list. */
function innerKeys(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(innerKeys)
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, inner]) => [key, ...innerKeys(inner)])
  }
  return []
}

function fields(
  core: Core,
  source: string,
  type: string,
  rid: string,
  was: Row,
  now: Row,
  why: Why
): void {
  for (const field of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const a = asText(was[field])
    const b = asText(now[field])
    if (a !== b) {
      say(core, source, type, rid, field, a, b, why)
    }
  }
}

const asText = (value: unknown): string | null =>
  value === null || value === undefined
    ? null
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)

function say(
  core: Core,
  source: string,
  type: string,
  rid: string,
  field: string,
  was: string | null,
  now: string | null,
  why: Why
): void {
  core.store.run(
    'insert into entry_change(source, type, rid, field, was, now, at, who, log_n) values (?,?,?,?,?,?,?,?,?)',
    source,
    type,
    rid,
    field,
    was,
    now,
    why.at,
    why.who,
    why.log
  )
}

/** What was written from this record may be wrong now: mark it and ask for it to be done again. */
function outdated(core: Core, type: string, rid: string, at: number, title?: string): void {
  const facts = core.store.all(
    'select f.id, f.uid, f.node from made_from m join fact f on f.id=m.fact where m.type=? and m.id=? and f.until_n is null',
    type,
    rid
  )
  for (const fact of facts) {
    core.store.run('update fact set old=1 where id=?', fact.id)
    touch(core, fact.node, at)
    putJob(core, {
      kind: 'summary',
      key: `summary:${fact.id}`,
      nodes: [fact.node],
      entries: [{ type, id: rid }],
      text: `Write this again, a record behind it changed: ${fact.uid}`
    })
  }
  const linked = core.store.all(
    "select id, node from attach where ref_kind='crm' and ref_id=? and ref_type=? and until_n is null",
    rid,
    type
  )
  for (const row of linked) {
    if (title) {
      core.store.run('update attach set title=? where id=?', title, row.id)
    }
    touch(core, row.node, at)
  }
}

export const hasNode = (core: Core, type: string, rid: string): boolean =>
  core.store.get(
    "select 1 from attach where ref_kind='crm' and ref_id=? and ref_type=? and until_n is null",
    rid,
    type
  ) !== undefined

/** The nearest thing first: an entry of a project belongs to the project before the company. */
const WAYS: [string, string][] = [
  ['project_id', 'projects'],
  ['service_id', 'services'],
  ['company_id', 'companies'],
  ['contact_id', 'contacts']
]

/** A record that names another one, whose node is known, goes there without asking a model. */
function linkByIds(
  core: Core,
  caller: Caller,
  type: string,
  rid: string,
  record: Row,
  title: string,
  n: number,
  at: number
): boolean {
  for (const [field, other] of WAYS) {
    if (!record[field]) {
      continue
    }
    const nodes = core.store.all(
      "select distinct node from attach where ref_kind='crm' and ref_id=? and ref_type=? and sure=1 and state='linked' and until_n is null",
      String(record[field]),
      other
    )
    if (nodes.length === 1) {
      putAttach(
        core,
        caller,
        nodes[0]!.node,
        {
          section: type === 'tasks' ? 'tasks' : type === 'files' ? 'files' : 'crm',
          ref: { kind: 'crm', id: rid, type },
          title,
          at: record.occurred_on ?? record.created_at ?? null,
          sure: 0.95
        },
        n,
        at
      )
      return true
    }
  }
  return false
}

/** Gone in the CRM: the copy keeps it, marked, and it no longer counts in any sum. */
export function remove(core: Core, row: Row, why: Why, at: number): void {
  core.store.run('update entry set gone=1 where id=?', row.id)
  dropDoc(core, 'record', row.id)
  say(core, row.source, row.type, row.rid, 'record', null, 'removed', why)
  core.store.run(
    "update attach set sub='removed in the CRM' where ref_kind='crm' and ref_id=? and ref_type=? and until_n is null",
    row.rid,
    row.type
  )
  outdated(core, row.type, row.rid, at)
}
