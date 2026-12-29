import type { KnowledgeFact, KnowledgeSource } from '../shared/knowledge/knowledge-types.ts'
import { check } from './already.ts'
import { ADD, EDIT, WORKER, reader, type Caller, type Core } from './core.ts'
import { dropDoc, putDoc } from './docs.ts'
import { badRequest, forbidden, notFound } from './fault.ts'
import { putJob } from './jobs.ts'
import { OWNER } from './memory.ts'
import { iso, isoOrNull, newUid, type Row } from './store.ts'

const SOURCES = new Set(['typed', 'voice', 'chat', 'crm', 'file', 'item', 'ai'])
export type SourceInput = { kind?: string; ref?: string; title?: string; at?: string }
export type FactInput = {
  text: string
  slot?: string
  value?: string
  source?: SourceInput
  sure?: number
  madeFrom?: { type: string; id: string }[]
  private?: boolean
}

export function toFact(core: Core, row: Row): KnowledgeFact {
  return {
    id: row.uid,
    node: core.memory.nodes.get(row.node)!.uid,
    text: row.text,
    slot: row.slot,
    value: row.value,
    by: row.by,
    source: toSource(row),
    from: iso(row.from_at),
    until: isoOrNull(row.until_at),
    sure: row.sure,
    old: row.old === 1
  }
}

export function toSource(row: Row): KnowledgeSource {
  return {
    kind: row.source_kind,
    ref: row.source_ref,
    title: row.source_title,
    at: iso(row.source_at)
  }
}

export function touch(core: Core, node: number, at: number): void {
  core.store.run('update node set changed_at=? where id=?', at, node)
  core.memory.nodes.get(node)!.changedAt = at
  core.note(node)
}

export function addFact(
  core: Core,
  caller: Caller,
  node: number,
  input: FactInput,
  n: number,
  at: number
): number {
  const text = core.text(input.text, 'text', 20_000)
  if (text === '') {
    throw badRequest('The text is empty.')
  }
  const kind = input.source?.kind ?? (caller.who === WORKER ? 'ai' : 'typed')
  if (!SOURCES.has(kind)) {
    throw badRequest('Unknown kind of source.')
  }
  const given = Date.parse(input.source?.at ?? '')
  const sourceAt = Number.isNaN(given) ? at : given
  const id = core.store.run(
    `insert into fact(uid, node, text, slot, value, by, source_kind, source_ref, source_title, source_at, sure, private, from_at, from_n)
     values (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    newUid('f'),
    node,
    text,
    input.slot ? core.text(input.slot, 'slot', 200) : null,
    input.value ? core.text(input.value, 'value', 2000) : null,
    caller.who,
    kind,
    input.source?.ref ? core.text(input.source.ref, 'source', 2000) : null,
    input.source?.title ? core.text(input.source.title, 'source title', 500) : null,
    sourceAt,
    Math.min(1, Math.max(0, input.sure ?? 1)),
    input.private ? 1 : 0,
    sourceAt,
    n
  )
  for (const made of input.madeFrom ?? []) {
    core.store.run(
      'insert or ignore into made_from(fact, type, id) values (?,?,?)',
      id,
      String(made.type),
      String(made.id)
    )
  }
  putDoc(core, 'fact', id, node, '', text, input.private)
  touch(core, node, at)
  return id
}

export function factRow(core: Core, caller: Caller, uid: unknown): Row {
  const row = core.store.get('select * from fact where uid=?', String(uid))
  if (!row || (row.private === 1 && reader(caller) !== OWNER)) {
    throw notFound()
  }
  const node = core.node(caller, core.memory.nodes.get(row.node)!.uid, EDIT)
  if (caller.who === WORKER && row.by !== WORKER) {
    throw forbidden('A person wrote this. Suggest the change instead.')
  }
  return { ...row, node: node.id }
}

/** No longer true, but still there with its dates. */
export function endFact(core: Core, row: Row, n: number, at: number, replacedBy?: number): void {
  core.store.run(
    'update fact set until_n=?, until_at=?, replaced_by=? where id=? and until_n is null',
    n,
    Math.max(at, row.from_at),
    replacedBy ?? null,
    row.id
  )
  dropDoc(core, 'fact', row.id)
  touch(core, row.node, at)
}

export function factAdd(
  core: Core,
  caller: Caller,
  params: FactInput & { node: string; anyway?: boolean },
  vector: Int8Array | null
) {
  const node = core.node(caller, params.node, ADD)
  const checked = check(
    core,
    caller,
    { text: params.text, parent: params.node, as: 'fact' },
    vector
  )
  if (!params.anyway && checked.verdict !== 'new') {
    return { result: 'check' as const, check: checked }
  }
  return core.change(caller, { what: 'fact.add' }, (n, at) => {
    const id = addFact(core, caller, node.id, params, n, at)
    if (params.anyway && checked.verdict !== 'new') {
      putJob(core, {
        kind: 'double',
        key: `double:fact:${id}`,
        nodes: [
          ...new Set([node.id, ...checked.found.map((one) => core.memory.byUid.get(one.node.id)!)])
        ],
        text: 'A fact was added although something like it is in the tree.'
      })
    }
    return {
      result: 'added' as const,
      fact: toFact(core, core.store.get('select * from fact where id=?', id)!),
      change: n
    }
  })
}

export function factEnd(core: Core, caller: Caller, params: { id: string }) {
  const row = factRow(core, caller, params.id)
  return core.change(caller, { what: 'fact.end' }, (n, at) => {
    endFact(core, row, n, at)
    return {
      fact: toFact(core, core.store.get('select * from fact where id=?', row.id)!),
      change: n
    }
  })
}

/** Two time axes: when it was true, and when it was written. News that is older than what is known ends itself. */
export function factReplace(
  core: Core,
  caller: Caller,
  params: { id: string; text: string; source?: SourceInput }
) {
  const row = factRow(core, caller, params.id)
  return core.change(caller, { what: 'fact.replace' }, (n, at) => {
    const id = addFact(
      core,
      caller,
      row.node,
      { text: params.text, slot: row.slot ?? undefined, source: params.source },
      n,
      at
    )
    const fresh = core.store.get('select * from fact where id=?', id)!
    if (fresh.from_at < row.from_at) {
      endFact(core, fresh, n, row.from_at, row.id)
    } else {
      endFact(core, row, n, fresh.from_at, id)
    }
    return {
      fact: toFact(core, core.store.get('select * from fact where id=?', id)!),
      change: n
    }
  })
}

const MOST_ENDED = 200

/** What no longer holds, the last ended first. A fact taken back with undo never held, so it is left out. */
export function endedFacts(core: Core, caller: Caller, node: number): KnowledgeFact[] {
  const owner = reader(caller) === OWNER
  return core.store
    .all(
      `select f.* from fact f where f.node=? and f.until_n is not null and (f.private=0 or ?=1)
       and not exists (select 1 from change c where c.n=f.until_n and c.undo_of=f.from_n)
       order by f.until_at desc, f.id desc limit ?`,
      node,
      owner ? 1 : 0,
      MOST_ENDED
    )
    .map((row) => forReader(owner, toFact(core, row)))
}

export function factsOf(core: Core, caller: Caller, node: number, past = false): KnowledgeFact[] {
  const owner = reader(caller) === OWNER
  return core.store
    .all(`select * from fact where node=? ${past ? '' : 'and until_n is null'} order by id`, node)
    .filter((row) => owner || row.private === 0)
    .map((row) => forReader(owner, toFact(core, row)))
}

/** Others may read a fact without learning which chat or record of the owner it came from. */
export function forReader(owner: boolean, fact: KnowledgeFact): KnowledgeFact {
  return owner ? fact : { ...fact, source: { ...fact.source, ref: null, title: null } }
}
