import type { KnowledgeRel } from '../shared/knowledge/knowledge-types.ts'
import type { Caller, Core } from './core.ts'
import { KnowledgeFault } from './fault.ts'
import { MAIN, OWNER, type Place, type StructureRow } from './memory.ts'
import { keyBetween } from './order-key.ts'
import { putJob } from './jobs.ts'

export type After = string | null | undefined

/** Closes the place a node has now in one structure and opens the new one; null only closes it. */
export function setPlace(
  core: Core,
  structure: StructureRow,
  node: number,
  place: Omit<Place, 'n'> | null,
  n: number
): void {
  const old = structure.places.get(node)
  noteShown(core, structure, node)
  if (old && old.n === n) {
    core.store.run(
      'delete from place where structure=? and node=? and from_n=?',
      structure.id,
      node,
      n
    )
  } else {
    core.store.run(
      'update place set until_n=? where structure=? and node=? and until_n is null',
      n,
      structure.id,
      node
    )
  }
  if (place) {
    core.store.run(
      'insert into place(structure, node, parent, rel, ord, waiting, hand, from_n) values (?,?,?,?,?,?,?,?)',
      structure.id,
      node,
      place.parent,
      place.rel,
      place.ord,
      place.waiting ? 1 : 0,
      place.hand ? 1 : 0,
      n
    )
    structure.places.set(node, { ...place, hand: place.hand === true, n })
  } else {
    structure.places.delete(node)
  }
  core.note(node, structure.id)
  noteShown(core, structure, node)
  core.views.placed(structure, node)
}

/** The parent a node shows under, which in a personal structure may still be the one from Main. */
function noteShown(core: Core, structure: StructureRow, node: number): void {
  const main = core.memory.main.places
  const place = structure.places.get(node) ?? (structure.kind === 'blank' ? null : main.get(node))
  if (place) {
    core.note(place.parent)
    core.note(core.memory.living(structure.places, place.parent))
  }
}

/** A sort key behind one brother, first, or last. */
export function keyFor(
  core: Core,
  caller: Caller,
  structure: StructureRow,
  parent: number,
  after: After,
  moving?: number
): string {
  const view = core.view(caller, structure)
  const list = (view.kids.get(parent) ?? []).filter((id) => id !== moving)
  const ord = (i: number): string | null => (list[i] ? view.spots.get(list[i]!)!.ord : null)
  if (after === null) {
    return keyBetween(null, ord(0))
  }
  const at =
    after === undefined ? list.length - 1 : list.indexOf(core.memory.byUid.get(after) ?? -1)
  if (at < 0) {
    return keyBetween(ord(list.length - 1), null)
  }
  return keyBetween(ord(at), ord(at + 1))
}

/** Who sees a node through what stands above it, so a move that would change that can be found. */
function rightsFrom(core: Core, parent: number): string {
  const people = [...new Set(core.memory.grants.map((grant) => grant.who))].sort()
  return people
    .map((who) => `${who}:${parent === 0 ? 0 : core.memory.right(who, parent)}`)
    .join(' ')
}

export function changesAccess(core: Core, node: number, parent: number): boolean {
  if (core.memory.grants.length === 0 || core.memory.nodes.get(node)?.private) {
    return false
  }
  const old = core.memory.main.places.get(node)
  const from = old ? core.memory.living(core.memory.main.places, old.parent) : 0
  return rightsFrom(core, from) !== rightsFrom(core, parent)
}

export function move(
  core: Core,
  caller: Caller,
  structure: StructureRow,
  node: number,
  parent: number,
  options: { after?: After; rel?: KnowledgeRel },
  n: number
): void {
  const view = core.view(caller, structure)
  if (parent !== 0 && view.under(parent, node)) {
    throw new KnowledgeFault('loop', 'A node cannot go below itself.')
  }
  if (parent !== 0 && !view.spots.has(parent)) {
    throw new KnowledgeFault('not_found', 'This is not in the tree.')
  }
  if (structure.id === MAIN && caller.who !== OWNER && changesAccess(core, node, parent)) {
    throw new KnowledgeFault('forbidden', 'This move would change who can see it.')
  }
  const old = structure.places.get(node) ?? core.memory.main.places.get(node)
  const ord = keyFor(core, caller, structure, parent, options.after, node)
  const rel = options.rel ?? relAt(core, caller, structure, parent, node) ?? old?.rel ?? 'part'
  const previous = structure.id === MAIN ? structure.places.get(node) : undefined
  const hand = caller.how !== 'worker'
  setPlace(core, structure, node, { parent, rel, ord, waiting: false, hand }, n)
  if (structure.id === MAIN && previous) {
    keepPersonalPlaces(core, node, previous, n)
  }
}

/** Among steps a new one is a step. */
function relAt(
  core: Core,
  caller: Caller,
  structure: StructureRow,
  parent: number,
  moving: number
): KnowledgeRel | undefined {
  const view = core.view(caller, structure)
  const brother = (view.kids.get(parent) ?? []).find((id) => id !== moving)
  return brother === undefined ? undefined : view.spots.get(brother)!.rel
}

/** Main may move above a place a person chose. If that closes a ring, this person keeps the old place. */
export function keepPersonalPlaces(core: Core, node: number, old: Place, n: number): void {
  for (const structure of core.memory.structures.values()) {
    if (structure.kind !== 'changes' || structure.places.size === 0 || structure.places.has(node)) {
      continue
    }
    if (inRing(core, structure, node)) {
      setPlace(core, structure, node, { ...old, waiting: false }, n)
    }
  }
}

export function inRing(core: Core, structure: StructureRow, start: number): boolean {
  const main = core.memory.main.places
  const blank = structure.kind === 'blank'
  let at = start
  for (let guard = 0; guard < 10_000; guard++) {
    const place = structure.places.get(at) ?? (blank ? undefined : main.get(at))
    if (!place) {
      return false
    }
    at = core.memory.living(structure.places.has(at) ? structure.places : main, place.parent)
    if (at === 0) {
      return false
    }
    if (at === start) {
      return true
    }
  }
  return true
}

/** A new node stands where the person put it; its place in Main is a first guess the worker looks at. */
export function placeNew(
  core: Core,
  caller: Caller,
  structure: StructureRow,
  node: number,
  parent: number,
  options: { after?: After; rel?: KnowledgeRel },
  n: number
): void {
  const main = core.memory.main
  if (structure.id === MAIN) {
    const ord = keyFor(core, caller, main, parent, options.after)
    const rel = options.rel ?? relAt(core, caller, main, parent, node) ?? 'part'
    setPlace(core, main, node, { parent, rel, ord, waiting: false }, n)
    return
  }
  const mainParent = main.places.has(parent) ? parent : 0
  const rel = options.rel ?? relAt(core, caller, structure, parent, node) ?? 'part'
  const ord = keyFor(core, caller, structure, parent, options.after)
  setPlace(
    core,
    main,
    node,
    {
      parent: mainParent,
      rel,
      ord: keyFor(core, caller, main, mainParent, undefined),
      waiting: true
    },
    n
  )
  setPlace(core, structure, node, { parent, rel, ord, waiting: false }, n)
  putJob(core, {
    kind: 'place',
    key: `place:${node}`,
    nodes: [node],
    text: 'Find its place in Main.'
  })
}
