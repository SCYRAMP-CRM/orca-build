import type { Caller, Core } from './core.ts'
import { WORKER } from './core.ts'
import { dropDoc, putDoc, putNodeDoc } from './docs.ts'
import { touch } from './facts.ts'
import { KnowledgeFault, notFound } from './fault.ts'
import { MAIN, OWNER, toPlace } from './memory.ts'
import { patchNode } from './nodes.ts'
import { inRing, keepPersonalPlaces, setPlace } from './places.ts'
import type { Row } from './store.ts'

const changedLater = (): KnowledgeFault =>
  new KnowledgeFault('conflict', 'Something here was changed again later.')

/** Takes one change back by writing a new one. It refuses if anything it touched was changed since. */
export function undo(core: Core, caller: Caller, params: { change: number }) {
  const target = Number(params.change)
  const row = core.store.get('select * from change where n=?', target)
  const may = row && (row.who === caller.who || (caller.who === OWNER && row.who === WORKER))
  if (!row || !may) {
    throw notFound()
  }
  if (core.store.get('select 1 from change where undo_of=?', target)) {
    throw new KnowledgeFault('conflict', 'This was already taken back.')
  }
  const info = {
    what: 'undo',
    structure: row.structure ?? undefined,
    title: row.title,
    undoOf: target
  }
  return core.change(caller, info, (n, at) => {
    undoMerged(core, target, at)
    undoNodes(core, target, n, at)
    undoPlaces(core, target, n)
    undoFacts(core, target, n, at)
    refuseRings(core, target)
    undoDated(core, 'edge', target, n)
    undoDated(core, 'attach', target, n)
    core.store.run('update version set title = title || ? where n=?', ' (taken back)', target)
    return { change: n }
  })
}

/** What was joined or moved since may stand the other way round now; then nothing is taken back. */
function refuseRings(core: Core, target: number): void {
  const rows = core.store.all(
    `select 0 structure, node from node_was where n=?1
     union select structure, node from place where from_n=?1 or until_n=?1`,
    target
  )
  for (const { structure, node } of rows) {
    if (inRing(core, core.memory.structures.get(structure)!, node)) {
      throw changedLater()
    }
  }
}

type Touched = { structure: number; node: number; made?: Row; closed?: Row }

function undoPlaces(core: Core, target: number, n: number): void {
  const rows = core.store.all('select * from place where from_n=?1 or until_n=?1', target)
  const touched = new Map<string, Touched>()
  for (const row of rows) {
    const key = `${row.structure} ${row.node}`
    const one: Touched = touched.get(key) ?? { structure: row.structure, node: row.node }
    if (row.from_n === target) {
      one.made = row
    } else {
      one.closed = row
    }
    touched.set(key, one)
  }
  for (const { structure: id, node, made, closed } of touched.values()) {
    const structure = core.memory.structures.get(id)!
    const now = structure.places.get(node)
    const before = now && { ...now }
    if (made ? now?.n !== target : now !== undefined) {
      throw changedLater()
    }
    if (closed) {
      const place = toPlace(closed)
      if (ringed(core, id, node, place.parent, touched)) {
        throw changedLater()
      }
      setPlace(core, structure, node, place, n)
      if (id === MAIN && before) {
        keepPersonalPlaces(core, node, before, n)
      }
    } else if (id !== 0 || core.memory.nodes.get(node)!.state === 'live') {
      setPlace(core, structure, node, null, n)
    }
  }
}

function ringed(
  core: Core,
  structure: number,
  node: number,
  parent: number,
  touched: Map<string, unknown>
): boolean {
  const own = core.memory.structures.get(structure)!.places
  for (let at = parent, guard = 0; at !== 0 && guard < 10_000; guard++) {
    if (at === node) {
      return true
    }
    if (touched.has(`${structure} ${at}`)) {
      return false
    }
    at = (own.get(at) ?? core.memory.main.places.get(at))?.parent ?? 0
  }
  return false
}

function undoNodes(core: Core, target: number, n: number, at: number): void {
  for (const was of core.store.all('select * from node_was where n=?', target)) {
    if (
      core.store.get('select 1 from node_was where node=? and n>? and n<?', was.node, target, n)
    ) {
      throw changedLater()
    }
    patchNode(
      core,
      was.node,
      {
        name: was.name,
        note: was.note,
        kind: was.kind,
        others: JSON.parse(was.others),
        private: was.private === 1,
        state: was.state,
        mergedInto: was.merged_into
      },
      n,
      at
    )
    if (was.state === 'live') {
      bringBackDocs(core, was.node)
    }
  }
  for (const { id } of core.store.all('select id from node where n=?', target)) {
    const others = core.store.get(
      'select 1 from fact where node=?1 and from_n<>?2 union select 1 from place where parent=?1 and from_n<>?2 and until_n is null',
      id,
      target
    )
    if (others) {
      throw changedLater()
    }
    patchNode(core, id, { state: 'retired' }, n, at)
  }
}

function bringBackDocs(core: Core, node: number): void {
  putNodeDoc(core, node)
  for (const fact of core.store.all('select * from fact where node=? and until_n is null', node)) {
    putDoc(core, 'fact', fact.id, node, '', fact.text, fact.private === 1)
  }
}

function undoFacts(core: Core, target: number, n: number, at: number): void {
  for (const fact of core.store.all('select * from fact where from_n=?1 or until_n=?1', target)) {
    if (fact.from_n === target && fact.until_n !== null && fact.until_n !== target) {
      throw changedLater()
    }
    if (fact.from_n === target) {
      core.store.run('update fact set until_n=?, until_at=? where id=?', n, at, fact.id)
      dropDoc(core, 'fact', fact.id)
    } else {
      core.store.run(
        'update fact set until_n=null, until_at=null, replaced_by=null where id=?',
        fact.id
      )
      putDoc(core, 'fact', fact.id, fact.node, '', fact.text, fact.private === 1)
    }
    touch(core, fact.node, at)
  }
}

function undoDated(core: Core, table: 'edge' | 'attach', target: number, n: number): void {
  core.store.run(`update ${table} set until_n=? where from_n=? and until_n is null`, n, target)
  core.store.run(`update ${table} set until_n=null where until_n=? and from_n<>?`, target, target)
  if (table === 'attach') {
    core.store.run(
      "delete from doc where kind='file' and ref in (select id from attach where until_n=?)",
      n
    )
  }
}

function undoMerged(core: Core, target: number, at: number): void {
  for (const row of core.store.all('select * from went_along where n=?', target)) {
    const [table, field] = row.part.split('.') as ['fact' | 'attach' | 'edge', 'node' | 'a' | 'b']
    core.store.run(`update ${table} set ${field}=? where id=?`, row.was, row.id)
    if (table !== 'edge') {
      const kind = table === 'fact' ? 'fact' : 'file'
      core.store.run('update doc set node=? where kind=? and ref=?', row.was, kind, row.id)
    }
    touch(core, row.was, at)
  }
}
