import { EDIT, WORKER, type Caller, type Core } from './core.ts'
import { KnowledgeFault, badRequest, forbidden } from './fault.ts'
import { MAIN, OWNER, type StructureRow } from './memory.ts'
import { otherNames, patchNode } from './nodes.ts'
import { changesAccess, inRing, setPlace } from './places.ts'

/** "It is fine where it is": takes the mark away without making a personal place. */
export function fine(
  core: Core,
  caller: Caller,
  params: { structure: string; id?: string; all?: boolean }
) {
  const structure = personal(core, caller, params.structure)
  return core.change(caller, { what: 'node.fine', structure: structure.id }, (n) => {
    if (params.all) {
      structure.seenN = n
      core.store.run('update structure set seen_n=? where id=?', n, structure.id)
    } else {
      const node = core.node(caller, params.id)
      const place = core.memory.main.places.get(node.id)
      if (place && !structure.places.has(node.id)) {
        setPlace(core, structure, node.id, { ...place, waiting: false }, n)
      }
    }
    const view = core.view(caller, structure)
    let left = 0
    for (const id of view.spots.keys()) {
      const node = core.memory.nodes.get(id)!
      left +=
        node.n > structure.seenN && !structure.places.has(id) && node.by !== caller.who ? 1 : 0
    }
    return { left, change: n }
  })
}

function personal(core: Core, caller: Caller, uid: unknown): StructureRow {
  const structure = core.structure(caller, uid)
  if (structure.kind === 'main') {
    throw badRequest('This is for a structure of your own.')
  }
  return structure
}

export function unplace(core: Core, caller: Caller, params: { structure: string; id: string }) {
  const structure = personal(core, caller, params.structure)
  const node = core.node(caller, params.id)
  return core.change(caller, { what: 'node.unplace', structure: structure.id }, (n) => {
    const list =
      structure.kind === 'blank' ? core.view(caller, structure).branch(node.id) : [node.id]
    for (const id of list) {
      if (structure.places.has(id)) {
        setPlace(core, structure, id, null, n)
      }
    }
    return { change: n }
  })
}

/** Nothing is deleted. What stood below shows under the next node up. */
export function retire(core: Core, caller: Caller, params: { id: string }) {
  const node = core.node(caller, params.id, EDIT)
  if (caller.who === WORKER && node.by !== WORKER) {
    throw forbidden('A person made this. Suggest it instead.')
  }
  const hasBelow = (core.view(caller).kids.get(node.id) ?? []).length > 0
  if (hasBelow && guards(core, node.id)) {
    throw new KnowledgeFault(
      'conflict',
      'This node decides who sees what is below it. Move that first.'
    )
  }
  return core.change(caller, { what: 'node.retire', title: node.name }, (n, at) => {
    patchNode(core, node.id, { state: 'retired' }, n, at)
    dropParts(core, node.id)
    return { change: n }
  })
}

const guards = (core: Core, id: number): boolean =>
  core.memory.nodes.get(id)!.private || core.memory.grants.some((grant) => grant.node === id)

/** Facts of a retired node leave the search but stay stored; undo brings them back. */
function dropParts(core: Core, node: number): void {
  for (const row of core.store.all('select id from doc where node=?', node)) {
    core.store.run('delete from doc where id=?', row.id)
    core.store.run('delete from vector where doc=?', row.id)
    core.later(() => core.vectors.delete(row.id))
  }
}

/** Somebody had the survivor below the joined node: there it takes the place the joined one had. */
function openPersonalRings(core: Core, node: number, into: number, n: number): void {
  for (const structure of core.memory.structures.values()) {
    if (structure.id !== MAIN && inRing(core, structure, into)) {
      const place = structure.places.get(node) ?? core.memory.main.places.get(node)
      setPlace(core, structure, into, place ? { ...place, waiting: false } : null, n)
    }
  }
}

/** The survivor takes over facts, links and files; `went_along` says where each came from. */
export function merge(core: Core, caller: Caller, params: { id: string; into: string }) {
  const node = core.node(caller, params.id, EDIT)
  const into = core.node(caller, params.into, EDIT)
  if (node.id === into.id) {
    throw badRequest('These are the same node.')
  }
  if (core.view(caller).under(into.id, node.id)) {
    throw new KnowledgeFault('loop', 'A node cannot be joined into one below itself.')
  }
  if (caller.who === WORKER) {
    throw forbidden('Suggest joining them instead.')
  }
  if (caller.who !== OWNER && (guards(core, node.id) || changesAccess(core, node.id, into.id))) {
    throw forbidden('This would change who can see it.')
  }
  return core.change(caller, { what: 'node.merge', title: node.name }, (n, at) => {
    const others = [...otherNames(core, into.id), node.name, ...otherNames(core, node.id)]
    const note = [into.id, node.id]
      .map((id) => core.store.get('select note from node where id=?', id)!.note)
      .filter(Boolean)
      .join('\n\n')
    const parts = [
      ['fact', 'node'],
      ['attach', 'node'],
      ['edge', 'a'],
      ['edge', 'b']
    ] as const
    for (const [table, field] of parts) {
      for (const row of core.store.all(`select id from ${table} where ${field}=?`, node.id)) {
        core.store.run(
          'insert into went_along(n, part, id, was) values (?,?,?,?)',
          n,
          `${table}.${field}`,
          row.id,
          node.id
        )
        core.store.run(`update ${table} set ${field}=? where id=?`, into.id, row.id)
      }
    }
    core.store.run("update doc set node=? where node=? and kind<>'node'", into.id, node.id)
    patchNode(core, node.id, { state: 'merged', mergedInto: into.id }, n, at)
    patchNode(core, into.id, { others, note }, n, at)
    openPersonalRings(core, node.id, into.id, n)
    return { change: n }
  })
}
