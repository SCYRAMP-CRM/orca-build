import type { KnowledgeCard, KnowledgeRef } from '../shared/knowledge/knowledge-types.ts'
import { reader, type Caller, type Core } from './core.ts'
import { MAIN, OWNER, type StructureRow } from './memory.ts'
import { iso } from './store.ts'
import type { View } from './view.ts'

const RIGHTS = ['view', 'view', 'add', 'edit'] as const

export function ref(core: Core, id: number): KnowledgeRef {
  const node = core.memory.nodes.get(id)!
  return { id: node.uid, name: node.name }
}

export function pathRefs(core: Core, view: View, id: number): KnowledgeRef[] {
  return view.path(id).map((at) => ref(core, at))
}

/** Against Main: moved by this person, added and not yet placed by the AI, or new and not looked at. */
function markOf(core: Core, view: View, id: number): KnowledgeCard['mark'] {
  const { structure, who } = view
  if (structure.id === MAIN) {
    return null
  }
  const node = core.memory.nodes.get(id)!
  const main = core.memory.main.places.get(id)
  if (node.by === who && main?.waiting) {
    return 'yours'
  }
  if (structure.places.has(id)) {
    const spot = view.spots.get(id)
    const above = core.views.get(core.memory.main, who).spots.get(id)?.parent ?? 0
    return spot && spot.parent !== above ? 'moved' : null
  }
  return structure.kind === 'changes' && node.n > structure.seenN && node.by !== who ? 'new' : null
}

export function card(core: Core, caller: Caller, view: View, id: number): KnowledgeCard {
  const node = core.memory.nodes.get(id)!
  const spot = view.spots.get(id)
  const mark = markOf(core, view, id)
  const kids = view.kids.get(id) ?? []
  const who = reader(caller)
  const above =
    mark === 'moved' ? (core.views.get(core.memory.main, who).spots.get(id)?.parent ?? 0) : 0
  return {
    id: node.uid,
    name: node.name,
    kind: node.kind,
    parent: spot && spot.parent !== 0 ? core.memory.nodes.get(spot.parent)!.uid : null,
    rel: spot?.rel ?? 'part',
    step: spot?.rel === 'step' ? stepOf(view, id, spot.parent) : null,
    order: spot?.ord ?? '',
    children: kids.length,
    below: view.below.get(id) ?? 0,
    mark,
    main: above === 0 ? null : ref(core, above),
    ghost: false,
    changedAt: iso(node.changedAt),
    missing: [],
    right: RIGHTS[core.memory.right(who, id)] ?? 'view',
    shared: who === OWNER && isShared(core, id)
  }
}

function stepOf(view: View, id: number, parent: number): number {
  let step = 0
  for (const kid of view.kids.get(parent) ?? []) {
    if (view.spots.get(kid)!.rel === 'step') {
      step++
    }
    if (kid === id) {
      break
    }
  }
  return step
}

function isShared(core: Core, id: number): boolean {
  if (core.memory.grants.length === 0) {
    return false
  }
  return core.memory.grants.some((grant) => core.memory.right(grant.who, id) > 0)
}

/** Outlines of what stood here in Main and was moved away by this person. */
export function ghosts(
  core: Core,
  caller: Caller,
  view: View,
  parent: number
): { ord: string; card: KnowledgeCard }[] {
  if (view.structure.kind !== 'changes') {
    return []
  }
  const main = core.views.get(core.memory.main, reader(caller))
  return (main.kids.get(parent) ?? [])
    .filter((id) => view.structure.places.has(id) && view.spots.get(id)?.parent !== parent)
    .map((id) => {
      const spot = main.spots.get(id)!
      const base = card(core, caller, view, id)
      return {
        ord: spot.ord,
        card: {
          ...base,
          parent: parent === 0 ? null : core.memory.nodes.get(parent)!.uid,
          order: spot.ord,
          rel: spot.rel,
          step: null,
          children: 0,
          below: 0,
          mark: null,
          main: null,
          ghost: true
        }
      }
    })
}

export function blankRest(core: Core, structure: StructureRow, caller: Caller): number {
  return structure.kind === 'blank' ? core.view(caller, structure).unplaced.size : 0
}
