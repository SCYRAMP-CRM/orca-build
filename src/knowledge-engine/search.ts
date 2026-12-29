import type { KnowledgeHit, KnowledgeItem } from '../shared/knowledge/knowledge-types.ts'
import { card, pathRefs } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import type { DocKind } from './docs.ts'
import { MAIN, OWNER } from './memory.ts'
import { clamp } from './tree-reads.ts'
import type { View } from './view.ts'
import { sentence, typed } from './word-search.ts'
import { isStop, nameKey, words } from './words.ts'

export type Found = {
  doc: number
  kind: DocKind
  ref: number
  node: number | null
  title: string
  body: string
  why: KnowledgeHit['why']
  score: number
  close: number
}
type Finder = { why: Found['why']; weight: number; docs: { id: number; close?: number }[] }

/** Rank fusion: how high a hit stands in each list counts, not scores that cannot be compared. */
const RANK_BASE = 20
/** The model finds everything a little alike; only what is about as close as the closest counts. */
const MEANING_REACH = 0.04

export type FindOptions = {
  typing?: boolean
  vector?: Int8Array | null
  limit?: number
  kinds?: DocKind[]
  within?: (node: number) => boolean
}

export function find(core: Core, caller: Caller, text: string, options: FindOptions): Found[] {
  const limit = options.limit ?? 20
  const seen = core.views.get(core.memory.main, reader(caller))
  const owner = reader(caller) === OWNER
  const allowed = (node: number | null): boolean =>
    node === null
      ? owner
      : (seen.spots.has(node) || (owner && core.memory.nodes.get(node)?.state === 'live')) &&
        (options.within?.(node) ?? true)
  const all = words(text)
  if (all.length === 0) {
    return []
  }
  const want = Math.max(60, limit * 3)
  const useful = all.filter((word) => !isStop(word))
  const chosen = useful.length > 0 ? useful : all
  const last = all.at(-1)!
  const unfinished = chosen.at(-1) === last ? chosen : [...chosen, last]
  const hits = options.typing
    ? typed(core, unfinished, limit, allowed)
    : sentence(core, chosen.slice(0, 24), allowed)
  const why = hits[0]?.guessed ? 'spelling' : 'words'
  const finders: Finder[] = [byName(core, text), { why, weight: 1.5, docs: hits.slice(0, want) }]
  if (options.typing) {
    finders.push(byStart(core, text))
  }
  if (options.vector) {
    finders.push(byMeaning(core, caller, options.vector, want, allowed))
  }
  return merge(core, finders, allowed, options.kinds).slice(0, limit)
}

/** Names that begin with what is typed so far, straight from the index on names. */
function byStart(core: Core, text: string): Finder {
  const key = nameKey(text)
  const rows = core.store.all(
    `select d.id from node n join doc d on d.kind='node' and d.ref=n.id
     where n.key >= ?1 and n.key < ?1 || char(1114111) order by n.key limit 60`,
    key
  )
  return { why: 'name', weight: 2, docs: rows.map((row) => ({ id: row.id })) }
}

function byName(core: Core, text: string): Finder {
  const key = nameKey(text)
  const rows = core.store.all(
    `select d.id from doc d where d.kind='node' and d.ref in
      (select id from node where key=?1 union select node from other_name where key=?1) limit 50`,
    key
  )
  return { why: 'name', weight: 4, docs: rows.map((row) => ({ id: row.id })) }
}

function byMeaning(
  core: Core,
  caller: Caller,
  vector: Int8Array,
  want: number,
  allowed: (node: number | null) => boolean
): Finder {
  const owner = allowed(null)
  const docs: { id: number; close: number }[] = []
  // The owner may see all, so the filter runs after; for others it runs before the ranking.
  const mine = owner ? null : docsOf(core, core.view(caller))
  const nearest = core.vectors.nearest(vector, want, mine ? (doc) => mine.has(doc) : undefined)
  const best = nearest[0]?.close ?? 0
  for (const near of nearest) {
    if (near.close >= best - MEANING_REACH) {
      docs.push({ id: near.doc, close: near.close })
    }
  }
  return { why: 'meaning', weight: 1, docs }
}

/** Kept as long as nothing changes, because reading it costs more than the search itself. */
const kept = new WeakMap<View, { change: number; docs: Set<number> }>()

function docsOf(core: Core, view: View): Set<number> {
  const change = core.lastChange()
  const old = kept.get(view)
  if (old?.change === change) {
    return old.docs
  }
  const rows = core.store.all(
    'select id from doc where private=0 and node in (select value from json_each(?))',
    JSON.stringify([...view.spots.keys()])
  )
  const docs = new Set(rows.map((row) => row.id as number))
  kept.set(view, { change, docs })
  return docs
}

function merge(
  core: Core,
  finders: Finder[],
  allowed: (node: number | null) => boolean,
  kinds?: DocKind[]
): Found[] {
  const scores = new Map<
    number,
    { score: number; why: Found['why']; best: number; close: number }
  >()
  for (const finder of finders) {
    finder.docs.forEach((doc, rank) => {
      const points = finder.weight / (RANK_BASE + rank)
      const old = scores.get(doc.id)
      if (!old) {
        scores.set(doc.id, { score: points, why: finder.why, best: points, close: doc.close ?? 0 })
        return
      }
      old.score += points
      old.close = Math.max(old.close, doc.close ?? 0)
      if (points > old.best) {
        old.best = points
        old.why = finder.why
      }
    })
  }
  const out: Found[] = []
  for (const [id, { score, why, close }] of [...scores].sort((a, b) => b[1].score - a[1].score)) {
    const row = core.store.get('select * from doc where id=?', id)
    if (
      row &&
      allowed(row.node) &&
      (row.private === 0 || allowed(null)) &&
      (!kinds || kinds.includes(row.kind))
    ) {
      const { kind, ref: of, node, title, body } = row
      out.push({ doc: id, kind, ref: of, node, title, body, why, score, close })
    }
    if (out.length >= 200) {
      break
    }
  }
  return out
}

/** One line per node: its best hit, with where it stands in the structure one is looking at. */
export function search(
  core: Core,
  caller: Caller,
  params: { structure?: string; q: string; typing?: boolean; limit?: number },
  vector: Int8Array | null
) {
  const started = performance.now()
  const view = core.view(caller, core.structure(caller, params.structure))
  const q = core.text(params.q, 'q', 2000)
  const limit = clamp(params.limit, 1, 100, 20)
  const found = find(core, caller, q, { typing: params.typing === true, vector, limit: limit * 4 })
  const hits: KnowledgeHit[] = []
  const records: KnowledgeItem[] = []
  const taken = new Set<number>()
  for (const hit of found) {
    if (hit.node === null) {
      records.push(recordItem(core, hit))
    } else if (!taken.has(hit.node) && hits.length < limit) {
      taken.add(hit.node)
      hits.push(toHit(core, caller, view, hit))
    }
  }
  return {
    hits,
    records: records.slice(0, limit),
    took: Math.round((performance.now() - started) * 10) / 10
  }
}

export function toHit(core: Core, caller: Caller, view: View, hit: Found): KnowledgeHit {
  const node = hit.node!
  const inside = view.spots.has(node)
  const shown = inside ? view : core.view(caller, core.memory.structures.get(MAIN)!)
  return {
    card: card(core, caller, view, node),
    path: pathRefs(core, shown, node),
    why: hit.why,
    snippet: hit.kind === 'node' ? short(hit.body) || null : short(hit.body || hit.title),
    in: hit.kind
  }
}

export const short = (text: string, most = 160): string => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line
}

function recordItem(core: Core, hit: Found): KnowledgeItem {
  const row = core.store.get('select type, rid, changed from entry where id=?', hit.ref)!
  return {
    id: `${row.type}:${row.rid}`,
    node: '',
    section: 'crm',
    title: hit.title,
    sub: short(hit.body, 120),
    at: row.changed,
    ref: { kind: 'crm', type: row.type, id: row.rid },
    state: 'linked',
    sure: 1
  }
}
