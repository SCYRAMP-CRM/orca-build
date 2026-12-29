import type { KnowledgeRef, KnowledgeStructure } from '../shared/knowledge/knowledge-types.ts'
import { blankRest, ref } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { badRequest } from './fault.ts'
import { MAIN, OWNER, type StructureRow } from './memory.ts'
import { parentOf } from './nodes.ts'
import { keyFor, setPlace } from './places.ts'
import { newUid } from './store.ts'

function describe(core: Core, caller: Caller, structure: StructureRow): KnowledgeStructure {
  return {
    id: structure.uid,
    name: structure.name,
    kind: structure.kind,
    owner: structure.owner,
    placed: core.view(caller, structure).spots.size,
    notPlaced: blankRest(core, structure, caller)
  }
}

export function list(core: Core, caller: Caller, name: string) {
  const structures = [...core.memory.structures.values()]
    .filter((structure) => structure.id === MAIN || structure.owner === caller.who)
    .map((structure) => describe(core, caller, structure))
  const chosen = core.store.get('select structure from current where who=?', caller.who)
  const current = core.memory.structures.get(chosen?.structure ?? MAIN) ?? core.memory.main
  return {
    structures,
    current: current.uid,
    me: { name, owner: caller.who === OWNER }
  }
}

const MOST_OWN = 20

export function create(core: Core, caller: Caller, params: { kind: string; name?: string }) {
  if (params.kind !== 'changes' && params.kind !== 'blank') {
    throw badRequest('Choose changes on Main or an empty start.')
  }
  const kind = params.kind
  const own = [...core.memory.structures.values()].filter((one) => one.owner === caller.who)
  if (own.length >= MOST_OWN) {
    throw badRequest(`At most ${MOST_OWN} structures each.`)
  }
  const usual = kind === 'changes' ? 'Mine' : 'My own'
  const name = core.text(params.name ?? usual, 'name', 100) || usual
  return core.change(caller, { what: 'structure.create', title: name }, (n, at) => {
    const uid = newUid('s')
    const id = core.store.run(
      'insert into structure(uid, owner, kind, name, at, seen_n) values (?,?,?,?,?,?)',
      uid,
      caller.who,
      kind,
      name,
      at,
      n
    )
    const row: StructureRow = {
      id,
      uid,
      owner: caller.who,
      kind,
      name,
      seenN: n,
      places: new Map()
    }
    core.memory.structures.set(id, row)
    return describe(core, caller, row)
  })
}

export function use(core: Core, caller: Caller, params: { structure: string }) {
  const structure = core.structure(caller, params.structure)
  core.store.run(
    'insert or replace into current(who, structure) values (?,?)',
    caller.who,
    structure.id
  )
  return { current: structure.uid }
}

/** Copies Main's places of one branch into an empty tree; what is already placed there stays. */
export function takeBranch(
  core: Core,
  caller: Caller,
  params: { structure: string; node: string; parent: string | null }
) {
  const structure = core.structure(caller, params.structure)
  if (structure.kind !== 'blank') {
    throw badRequest('Only a structure you began empty takes a branch over.')
  }
  const node = core.node(caller, params.node)
  const parent = parentOf(core, caller, params.parent, 1)
  const main = core.view(caller)
  return core.change(
    caller,
    { what: 'structure.takeBranch', structure: structure.id, title: node.name },
    (n) => {
      const top = keyFor(core, caller, structure, parent, undefined)
      let placed = 0
      for (const id of main.branch(node.id)) {
        if (structure.places.has(id)) {
          continue
        }
        const spot = main.spots.get(id)!
        const place = id === node.id ? { ...spot, parent, ord: top } : spot
        setPlace(core, structure, id, { ...place, waiting: false }, n)
        placed++
      }
      return { placed, change: n }
    }
  )
}

type Differ = {
  id: string
  name: string
  here: KnowledgeRef | null
  main: KnowledgeRef | null
}

/** Only a different node above counts; a different order alone does not. */
export function compare(core: Core, caller: Caller, params: { structure: string; node?: string }) {
  const structure = core.structure(caller, params.structure)
  const view = core.view(caller, structure)
  const main = core.views.get(core.memory.main, reader(caller))
  const top = params.node ? core.node(caller, params.node).id : 0
  const differ: Differ[] = []
  let same = 0
  const nodes = structure.kind === 'blank' ? view.spots.keys() : structure.places.keys()
  for (const id of nodes) {
    const here = view.spots.get(id)
    const there = main.spots.get(id)
    if (!here || !there || (top !== 0 && !view.under(id, top))) {
      continue
    }
    if (here.parent === there.parent) {
      same++
    } else {
      differ.push({
        ...ref(core, id),
        here: here.parent === 0 ? null : ref(core, here.parent),
        main: there.parent === 0 ? null : ref(core, there.parent)
      })
    }
  }
  return { differ, same }
}
