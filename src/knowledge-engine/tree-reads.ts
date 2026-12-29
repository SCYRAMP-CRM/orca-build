import type { KnowledgeCard } from '../shared/knowledge/knowledge-types.ts'
import { card, ghosts, pathRefs } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { badRequest, notFound } from './fault.ts'
import { MAIN, toPlace, type Place, type StructureRow } from './memory.ts'
import { nameKey } from './words.ts'
import { View } from './view.ts'

const MOST_CARDS = 5000

type OpenParams = {
  structure?: string
  node?: string | null
  nodes?: string[]
  depth?: number
  marks?: boolean
  at?: number
  limit?: number
  after?: string
}

/** The tree as it stood after one change, for looking back. */
export function viewAt(core: Core, caller: Caller, structure: StructureRow, n: number): View {
  const places = placesAt(core, structure.id, n)
  if (structure.kind !== 'changes') {
    return new View(core.memory, structure, reader(caller), places)
  }
  const main = placesAt(core, MAIN, n)
  for (const [node, place] of places) {
    main.set(node, place)
  }
  return new View(core.memory, { ...structure, kind: 'main' }, reader(caller), main)
}

export function placesAt(core: Core, structure: number, n: number): Map<number, Place> {
  const rows = core.store.all(
    'select * from place where structure=? and from_n<=? and (until_n is null or until_n>?)',
    structure,
    n,
    n
  )
  return new Map(rows.map((row) => [row.node, toPlace(row)]))
}

export function open(core: Core, caller: Caller, params: OpenParams) {
  const structure = core.structure(caller, params.structure)
  const view =
    params.at === undefined
      ? core.view(caller, structure)
      : viewAt(core, caller, structure, Number(params.at))
  const uids = params.nodes ?? [params.node ?? null]
  if (!Array.isArray(uids) || uids.length > 200) {
    throw badRequest('At most 200 nodes at once.')
  }
  const starts = uids.map((uid) => (uid === null ? 0 : core.node(caller, uid).id))
  const limit = clamp(params.limit, 1, 1000, 200)
  const cards: KnowledgeCard[] = []
  const more: Record<string, string> = {}
  const seen = new Set<number>()
  let level = starts
  for (let depth = clamp(params.depth, 1, 4, 1); depth > 0 && level.length > 0; depth--) {
    const next: number[] = []
    for (const parent of level) {
      if (seen.has(parent) || cards.length >= MOST_CARDS) {
        continue
      }
      seen.add(parent)
      const all = view.kids.get(parent) ?? []
      const from = params.after === undefined ? 0 : indexAfter(core, all, params.after)
      const list = all.slice(from, from + limit)
      cards.push(...list.map((id) => card(core, caller, view, id)))
      if (from + limit < all.length) {
        const key = parent === 0 ? '' : core.memory.nodes.get(parent)!.uid
        more[key] = core.memory.nodes.get(list.at(-1)!)!.uid
      }
      if (params.marks && params.at === undefined && from === 0) {
        cards.push(...ghosts(core, caller, view, parent).map((ghost) => ghost.card))
      }
      next.push(...list)
    }
    level = next
  }
  return { cards, more, change: core.lastChange() }
}

function indexAfter(core: Core, list: number[], uid: string): number {
  return list.indexOf(core.memory.byUid.get(uid) ?? -1) + 1
}

export function clamp(value: unknown, low: number, high: number, usual: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(high, Math.max(low, Math.floor(value)))
    : usual
}

export function path(core: Core, caller: Caller, params: { structure?: string; node: string }) {
  const view = core.view(caller, core.structure(caller, params.structure))
  const node = core.node(caller, params.node)
  return { path: view.spots.has(node.id) ? pathRefs(core, view, node.id) : [] }
}

/** The children of every node on the way, so the opened path stands among its neighbours. */
export function reveal(core: Core, caller: Caller, params: { structure?: string; node: string }) {
  const view = core.view(caller, core.structure(caller, params.structure))
  const node = core.node(caller, params.node)
  if (!view.spots.has(node.id)) {
    throw notFound()
  }
  const way = view.path(node.id)
  const cards: KnowledgeCard[] = []
  ;[0, ...way].forEach((parent, i) => {
    const list = (view.kids.get(parent) ?? []).slice(0, 200)
    const wanted = way[i]
    if (wanted !== undefined && !list.includes(wanted)) {
      list[list.length - 1] = wanted
    }
    cards.push(...list.map((id) => card(core, caller, view, id)))
  })
  return { cards, path: way.map((id) => core.memory.nodes.get(id)!.uid) }
}

export function unplaced(
  core: Core,
  caller: Caller,
  params: { structure?: string; q?: string; limit?: number; after?: string }
) {
  const view = core.view(caller, core.structure(caller, params.structure))
  const key = nameKey(params.q ?? '')
  const all = [...view.unplaced].filter(
    (id) => key === '' || nameKey(core.memory.nodes.get(id)!.name).includes(key)
  )
  const from = params.after === undefined ? 0 : indexAfter(core, all, params.after)
  const limit = clamp(params.limit, 1, 500, 100)
  const list = all.slice(from, from + limit)
  return {
    cards: list.map((id) => card(core, caller, view, id)),
    total: all.length,
    next: from + limit < all.length ? core.memory.nodes.get(list.at(-1)!)!.uid : null
  }
}
