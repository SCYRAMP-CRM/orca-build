import type { KnowledgeRef } from '../shared/knowledge/knowledge-types.ts'
import { ref } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { badRequest } from './fault.ts'
import { MAIN, toPlace, type Place, type StructureRow } from './memory.ts'
import { inRing, keepPersonalPlaces, setPlace } from './places.ts'
import { iso, newUid } from './store.ts'
import { placesAt, viewAt } from './tree-reads.ts'
import type { View } from './view.ts'

type Branch = { structure?: string; node?: string | null }

export function list(core: Core, caller: Caller, params: Branch) {
  const structure = core.structure(caller, params.structure)
  const top = params.node ? core.node(caller, params.node).id : 0
  const view = core.view(caller, structure)
  const rows = core.store
    .all('select * from version where structure=? order by id desc limit 500', structure.id)
    .filter((row) =>
      top === 0
        ? row.node === 0 || view.spots.has(row.node)
        : row.node === 0 || view.under(top, row.node) || view.under(row.node, top)
    )
  return {
    versions: rows.map((row) => ({
      id: row.uid,
      at: iso(row.at),
      by: row.by,
      title: row.title,
      why: row.why,
      moved: row.moved,
      change: row.n
    }))
  }
}

export function putVersion(
  core: Core,
  caller: Caller,
  structure: number,
  node: number,
  change: { n: number; at: number },
  words: { title: string; why?: string | null; moved?: number }
): string {
  const uid = newUid('v')
  core.store.run(
    'insert into version(uid, structure, node, n, title, why, by, at, moved) values (?,?,?,?,?,?,?,?,?)',
    uid,
    structure,
    node,
    change.n,
    words.title,
    words.why ?? null,
    caller.who,
    change.at,
    words.moved ?? 0
  )
  return uid
}

export function save(core: Core, caller: Caller, params: Branch & { title: string }) {
  const structure = core.structure(caller, params.structure)
  if (structure.id === MAIN) {
    core.ownerOnly(caller)
  }
  const node = params.node ? core.node(caller, params.node).id : 0
  const title = core.text(params.title, 'title', 200)
  if (title === '') {
    throw badRequest('Give it a name.')
  }
  return core.change(caller, { what: 'version.save', structure: structure.id, title }, (n, at) => ({
    id: putVersion(core, caller, structure.id, node, { n, at }, { title }),
    change: n
  }))
}

function placeAt(core: Core, structure: number, node: number, n: number): Place | null {
  const row = core.store.get(
    'select * from place where structure=? and node=? and from_n<=? and (until_n is null or until_n>?)',
    structure,
    node,
    n,
    n
  )
  return row ? toPlace(row) : null
}

/** Reads only the rows that changed in between, so it does not grow with the tree. */
export function compare(core: Core, caller: Caller, params: Branch & { from: number; to: number }) {
  const structure = core.structure(caller, params.structure)
  const from = Math.min(Number(params.from), Number(params.to))
  const to = Math.max(Number(params.from), Number(params.to))
  if (!Number.isInteger(from) || !Number.isInteger(to)) {
    throw badRequest('Say which two versions.')
  }
  const sees = core.view(caller).spots
  const top = params.node ? core.node(caller, params.node).id : 0
  const ends =
    top === 0 ? [] : [viewAt(core, caller, structure, from), viewAt(core, caller, structure, to)]
  const within = (id: number): boolean => top === 0 || ends.some((view) => view.under(id, top))
  const name = (id: number): KnowledgeRef | null =>
    id !== 0 && sees.has(id) ? ref(core, id) : null
  const moved: { id: string; name: string; was: KnowledgeRef | null; now: KnowledgeRef | null }[] =
    []
  const added: KnowledgeRef[] = []
  const rows = core.store.all(
    `select distinct node from place where structure=?1 and from_n>?2 and from_n<=?3
     union select node from place where structure=?1 and until_n>?2 and until_n<=?3`,
    structure.id,
    from,
    to
  )
  for (const { node } of rows) {
    if (!sees.has(node) || !within(node)) {
      continue
    }
    const was = placeAt(core, structure.id, node, from)
    const now = placeAt(core, structure.id, node, to)
    if (!was && now && core.memory.nodes.get(node)!.n > from) {
      added.push(ref(core, node))
    } else if (was?.parent !== now?.parent) {
      moved.push({ ...ref(core, node), was: name(was?.parent ?? 0), now: name(now?.parent ?? 0) })
    }
  }
  return { moved, added, retired: retiredBetween(core, caller, from, to) }
}

function retiredBetween(core: Core, caller: Caller, from: number, to: number): KnowledgeRef[] {
  return core.store
    .all("select distinct node from node_was where n>? and n<=? and state='live'", from, to)
    .filter(
      ({ node }) =>
        core.memory.nodes.get(node)!.state !== 'live' && core.memory.right(reader(caller), node) > 0
    )
    .map(({ node }) => ref(core, node))
}

/** Moves nodes back to where they stood. What came later stays with its parent, facts are not touched. */
export function back(
  core: Core,
  caller: Caller,
  params: { structure?: string; node: string | null; to: number }
) {
  const structure = core.structure(caller, params.structure)
  if (structure.id === MAIN) {
    core.ownerOnly(caller)
  }
  const to = Number(params.to)
  if (!Number.isInteger(to) || to < 0 || to > core.lastChange()) {
    throw badRequest('There is no such version.')
  }
  const top = params.node ? core.node(caller, params.node).id : 0
  const old = placesAt(core, structure.id, to)
  const then = viewAt(core, caller, structure, to)
  const now = core.view(caller, structure)
  const inThen = then.branch(top).filter((id) => id !== top)
  const inNow = now.branch(top).filter((id) => id !== top)
  const title = top === 0 ? 'the whole tree' : core.memory.nodes.get(top)!.name
  return core.change(caller, { what: 'version.back', structure: structure.id, title }, (n, at) => {
    const before = new Map<number, Place | undefined>()
    const restore = (id: number): void => {
      const target = old.get(id) ?? null
      if (!target && structure.id === MAIN) {
        return
      }
      const here = structure.places.get(id)
      if (!before.has(id) && !samePlace(target, here ?? null)) {
        before.set(id, here)
        setPlace(core, structure, id, target ? { ...target, waiting: false } : null, n)
      }
    }
    const stayed: KnowledgeRef[] = []
    inThen.forEach(restore)
    for (const id of inNow) {
      if (core.memory.nodes.get(id)!.n > to) {
        stayed.push(ref(core, id))
      } else {
        restore(id)
      }
    }
    openRing(core, structure, top, then, restore)
    // Nodes joined since can close a ring; such a node comes to the start and is named.
    for (const id of before.keys()) {
      if (inRing(core, structure, id)) {
        const place = structure.places.get(id) ?? core.memory.main.places.get(id)!
        setPlace(core, structure, id, { ...place, parent: 0, waiting: false }, n)
        stayed.push(ref(core, id))
      }
    }
    if (structure.id === MAIN) {
      for (const [id, place] of before) {
        if (place) {
          keepPersonalPlaces(core, id, place, n)
        }
      }
    }
    const words = { title: `Went back: ${title}`, moved: before.size }
    putVersion(core, caller, structure.id, top, { n, at }, words)
    return { moved: before.size, stayed, change: n }
  })
}

const samePlace = (a: Place | null, b: Place | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.parent === b.parent && a.rel === b.rel && a.ord === b.ord)

/** If the branch itself now stands below one of its old nodes, it goes back up too, as far as needed. */
function openRing(
  core: Core,
  structure: StructureRow,
  top: number,
  then: View,
  restore: (id: number) => void
): void {
  if (top === 0) {
    return
  }
  const ring = (): boolean => {
    return inRing(core, structure, top)
  }
  for (const id of then.path(top).toReversed()) {
    if (!ring()) {
      return
    }
    restore(id)
  }
}
