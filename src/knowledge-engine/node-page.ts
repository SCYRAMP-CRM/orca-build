import type { KnowledgeItem, KnowledgeSection } from '../shared/knowledge/knowledge-types.ts'
import { mayRead, toItem } from './attach.ts'
import { card, pathRefs, ref } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { endedFacts, factsOf } from './facts.ts'
import { badRequest } from './fault.ts'
import { MAIN, OWNER } from './memory.ts'
import { iso } from './store.ts'
import { clamp } from './tree-reads.ts'

const STORED: KnowledgeSection[] = ['documents', 'tasks', 'reports', 'files', 'crm']
const SECTIONS: KnowledgeSection[] = [...STORED, 'steps', 'history']
const SHOWN_FIRST = 3

export function get(core: Core, caller: Caller, params: { structure?: string; id: string }) {
  const structure = core.structure(caller, params.structure)
  const view = core.view(caller, structure)
  const node = core.node(caller, params.id)
  const id = node.id
  const page = card(core, caller, view, id)
  return {
    card: page,
    path: view.spots.has(id) ? pathRefs(core, view, id) : [],
    note: core.store.get('select note from node where id=?', id)!.note as string,
    otherNames: core.store.all('select name from other_name where node=?', id).map((r) => r.name),
    facts: factsOf(core, caller, id),
    ended: endedFacts(core, caller, id),
    links: linksOf(core, caller, id),
    sections: SECTIONS.map((name) => {
      const { items, total } = section(core, caller, {
        id: node.uid,
        section: name,
        limit: SHOWN_FIRST
      })
      return { section: name, count: total, first: items }
    }),
    also: [...core.memory.structures.values()]
      .filter(
        (other) => other.id !== structure.id && (other.id === MAIN || other.owner === caller.who)
      )
      .map((other) => ({ other, seen: core.view(caller, other) }))
      .filter(({ seen }) => seen.spots.has(id))
      .map(({ other, seen }) => ({ structure: other.uid, path: pathRefs(core, seen, id) }))
  }
}

function linksOf(core: Core, caller: Caller, id: number) {
  return core.store
    .all('select * from edge where (a=?1 or b=?1) and until_n is null order by id', id)
    .map((row) => ({ row, other: row.a === id ? row.b : row.a }))
    .filter(({ other }) => core.sees(caller, other))
    .map(({ row, other }) => ({ ...ref(core, other), kind: row.kind, label: row.label }))
}

type SectionParams = {
  id: string
  section: KnowledgeSection
  below?: boolean
  after?: string
  limit?: number
}
type SectionPage = {
  items: KnowledgeItem[]
  total: number
  next: string | null
  asOf: string | null
}

export function section(core: Core, caller: Caller, params: SectionParams): SectionPage {
  const node = core.node(caller, params.id)
  if (!SECTIONS.includes(params.section)) {
    throw badRequest('Unknown section.')
  }
  const from = Math.max(0, Number(params.after ?? 0) || 0)
  const limit = clamp(params.limit, 1, 200, 50)
  const page = (all: KnowledgeItem[], asOf: string | null = null): SectionPage => ({
    items: all.slice(from, from + limit),
    total: all.length,
    next: from + limit < all.length ? String(from + limit) : null,
    asOf
  })
  if (params.section === 'steps') {
    return page(stepsOf(core, caller, node.id))
  }
  if (params.section === 'history') {
    return page(historyOf(core, caller, node.id))
  }
  const nodes = params.below ? core.view(caller).branch(node.id) : [node.id]
  return stored(core, caller, nodes, params.section, from, limit)
}

function stored(
  core: Core,
  caller: Caller,
  nodes: number[],
  name: KnowledgeSection,
  from: number,
  limit: number
): SectionPage {
  const owner = reader(caller) === OWNER
  const list = JSON.stringify(nodes)
  const where = `node in (select value from json_each(?)) and section=? and until_n is null ${
    owner ? '' : "and ref_kind in ('file','link','node') and state='linked'"
  }`
  const total = core.store.get(`select count(*) c from attach where ${where}`, list, name)!.c
  const rows = core.store.all(
    `select * from attach where ${where} order by at desc, id desc limit ? offset ?`,
    list,
    name,
    limit,
    from
  )
  const run =
    name === 'crm' ? core.store.get("select last_run from source_state where source='crm'") : null
  return {
    items: rows.filter((row) => mayRead(caller, row)).map((row) => toItem(core, row)),
    total,
    next: from + limit < total ? String(from + limit) : null,
    asOf: run?.last_run ? iso(run.last_run) : null
  }
}

function stepsOf(core: Core, caller: Caller, id: number): KnowledgeItem[] {
  const view = core.view(caller)
  return (view.kids.get(id) ?? [])
    .filter((kid) => view.spots.get(kid)!.rel === 'step')
    .map((kid, i) => {
      const { uid, name, changedAt } = core.memory.nodes.get(kid)!
      return own(core, id, 'steps', uid, `${i + 1}. ${name}`, null, iso(changedAt))
    })
}

function own(
  core: Core,
  node: number,
  name: KnowledgeSection,
  id: string,
  title: string,
  sub: string | null,
  at: string
): KnowledgeItem {
  const uid = core.memory.nodes.get(node)!.uid
  return {
    id,
    node: uid,
    section: name,
    title,
    sub,
    at,
    ref: { kind: 'node', id: name === 'steps' ? id : uid },
    state: 'linked',
    sure: 1
  }
}

/** What happened to a node, newest first, without naming anything this person may not see. */
function historyOf(core: Core, caller: Caller, id: number): KnowledgeItem[] {
  const owner = reader(caller) === OWNER
  const rows = core.store.all(
    `select h.n, h.title, h.sub, c.who, c.at from (
       select n, 'before: ' || name title, note sub from node_was where node=?1
       union all select from_n, 'learned: ' || substr(text, 1, 200), null from fact where node=?1 and (private=0 or ?2=1)
       union all select until_n, 'no longer true: ' || substr(text, 1, 200), null from fact where node=?1 and until_n is not null and (private=0 or ?2=1)
       union all select from_n, 'moved', parent from place where node=?1 and structure=0
     ) h join change c on c.n = h.n order by h.n desc limit 500`,
    id,
    owner ? 1 : 0
  )
  return rows.map((row, i) => {
    const moved = row.title === 'moved'
    const parent = Number(row.sub)
    const known = moved && (parent === 0 || core.sees(caller, parent))
    const under = parent === 0 ? 'the start' : core.memory.nodes.get(parent)?.name
    const title = moved ? (known ? `placed under ${under}` : 'moved') : row.title
    const sub = [row.who, moved ? null : row.sub].filter(Boolean).join(' · ').slice(0, 300)
    return own(core, id, 'history', `h${row.n}_${i}`, title, sub, iso(row.at))
  })
}
