import type {
  KnowledgeAnswer,
  KnowledgeCard,
  KnowledgeSection
} from '../shared/knowledge/knowledge-types.ts'
import { card, pathRefs } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { factsOf, forReader, toFact } from './facts.ts'
import { asOf, read, run } from './figures.ts'
import { putJob } from './jobs.ts'
import { OWNER } from './memory.ts'
import { find, short, type Found } from './search.ts'
import type { View } from './view.ts'
import { alike, content, nameKey, words } from './words.ts'

const OPENING =
  /^\s*(please\s+)?(open|show( me)?|go to|take me to|bring up|i (want|need) to (learn|see|open|read|know|look at)( about| more about)?|kholo|dikhao)\s+/i
const SECTION_WORDS: Record<string, KnowledgeSection> = {
  documents: 'documents',
  document: 'documents',
  docs: 'documents',
  tasks: 'tasks',
  task: 'tasks',
  reports: 'reports',
  report: 'reports',
  files: 'files',
  file: 'files',
  entries: 'crm',
  crm: 'crm',
  steps: 'steps',
  process: 'steps',
  history: 'history'
}
/** Words that ask about the shape of the tree, not about something in it. */
const SHAPE = new Set(
  'part parts children list inside under below everything thing things kind kinds include includes contain contains consist offer offers belong belongs section folder know explain describe mean detail details information info learn'.split(
    ' '
  )
)
/** With this closeness the meaning counts although a word of the question is not there. */
const MEANS_IT = 0.88
const MOST_USED = 6

export type AskParams = { structure?: string; q: string; node?: string }

/** Rules pick the way before anything else runs: a sum, a page to open, or a search with its sources. */
export function ask(
  core: Core,
  caller: Caller,
  params: AskParams,
  vector: Int8Array | null
): KnowledgeAnswer {
  const q = core.text(params.q, 'q', 2000)
  const view = core.view(caller, core.structure(caller, params.structure))
  const top = params.node ? core.node(caller, params.node).id : 0
  const owner = reader(caller) === OWNER
  return (
    (owner ? figures(core, caller, q, top) : null) ??
    opening(core, caller, view, q) ??
    fromTree(core, caller, view, q, top, vector)
  )
}

const EMPTY: Omit<KnowledgeAnswer, 'kind' | 'text'> = {
  used: [],
  light: [],
  choices: [],
  open: null,
  figures: null,
  nearest: [],
  asOf: null
}

function figures(core: Core, caller: Caller, q: string, top: number): KnowledgeAnswer | null {
  const asked = read(q)
  if (!asked || !core.store.get('select 1 from entry where type=? limit 1', asked.query.type)) {
    return null
  }
  const main = core.view(caller)
  let rest = asked.rest
  let node = top
  let title = asked.title
  const named = namedNode(core, main, rest)
  if (named) {
    node = named.id
    rest = rest.filter((word) => !named.used.includes(word))
  }
  if (node !== 0) {
    title += ` for ${core.memory.nodes.get(node)!.name}`
  }
  if (rest.length > 0) {
    title += ` with "${rest.join(' ')}"`
  }
  const query = { ...asked.query, text: rest, nodes: node === 0 ? undefined : main.branch(node) }
  const done = run(core, query, title)
  const lines = done.rows.map(({ label, value, unit, count }) =>
    unit
      ? `${label}: ${unit} ${value.toLocaleString('en-IN', { minimumFractionDigits: 2 })} (${count})`
      : `${label}: ${value}`
  )
  const text = done.rows.some((row) => row.count > 0)
    ? `${title}. ${lines.join('. ')}.`
    : `${title}: nothing found.`
  const light = node === 0 ? [] : main.path(node).map((id) => core.memory.nodes.get(id)!.uid)
  return { ...EMPTY, kind: 'figures', text, figures: done, light, asOf: asOf(core) }
}

/** The longest run of words that is the name of a node. */
function namedNode(core: Core, view: View, rest: string[]): { id: number; used: string[] } | null {
  for (let size = Math.min(6, rest.length); size > 0; size--) {
    for (let from = 0; from + size <= rest.length; from++) {
      const used = rest.slice(from, from + size)
      const ids = namesakes(core, used.join(' ')).filter((id) => view.spots.has(id))
      if (ids.length === 1) {
        return { id: ids[0]!, used }
      }
    }
  }
  return null
}

const namesakes = (core: Core, key: string): number[] =>
  core.store
    .all('select id from node where key=?1 union select node id from other_name where key=?1', key)
    .map((row) => row.id)

function opening(core: Core, caller: Caller, view: View, q: string): KnowledgeAnswer | null {
  const said = OPENING.exec(q)
  const rest = said ? q.slice(said[0].length) : q
  let name = nameKey(rest).replace(/^(the|a|an|about|my|our) /, '')
  let section: KnowledgeSection | null = null
  let ids = visible(core, view, name)
  if (ids.length === 0) {
    const list = name.split(' ')
    const at = list.findIndex((word) => Object.hasOwn(SECTION_WORDS, word))
    if (at !== -1) {
      section = SECTION_WORDS[list[at]!]!
      const without = list.filter((word, i) => i !== at && word !== 'crm')
      name = without.join(' ').replace(/^(the|of|for|in|a|an) | (of|for|in|the)$/g, '')
      ids = visible(core, view, name)
    }
  }
  if (ids.length === 0 || (!said && section === null && words(q).length > 6)) {
    return null
  }
  if (ids.length > 1) {
    const choices = ids.slice(0, 8).map((id) => card(core, caller, view, id))
    return { ...EMPTY, kind: 'choose', text: 'Which one do you mean?', choices }
  }
  const { uid, name: found } = core.memory.nodes.get(ids[0]!)!
  return {
    ...EMPTY,
    kind: 'open',
    text: section ? `${found}: ${section}.` : `${found}.`,
    open: { node: uid, section },
    light: lightOf(core, view, [ids[0]!])
  }
}

const visible = (core: Core, view: View, key: string): number[] =>
  key === '' ? [] : namesakes(core, key).filter((id) => view.spots.has(id))

const lightOf = (core: Core, view: View, ids: number[]): string[] => [
  ...new Set(ids.flatMap((id) => view.path(id)).map((id) => core.memory.nodes.get(id)!.uid))
]

type Scored = { hit: Found; missing: string[]; part: number }

function fromTree(
  core: Core,
  caller: Caller,
  view: View,
  q: string,
  top: number,
  vector: Int8Array | null
): KnowledgeAnswer {
  const main = core.view(caller)
  const asked = content(q).filter((word) => !SHAPE.has(word))
  const within = top === 0 ? undefined : (node: number): boolean => main.under(node, top)
  const hits = find(core, caller, q, { vector, limit: 40, within, kinds: ['node', 'fact', 'file'] })
  const topWords = top === 0 ? [] : content(core.memory.nodes.get(top)!.name)
  const scored = hits
    .filter((hit) => hit.node !== null)
    .map((hit) => score(core, view.spots.has(hit.node!) ? view : main, hit, asked, topWords))
  const best = scored.reduce<Scored | null>((a, b) => (a && rank(a) >= rank(b) ? a : b), null)
  const sure =
    best !== null &&
    (best.missing.length === 0 || (best.hit.close >= MEANS_IT && best.part >= 0.34))
  if (!best || !sure || asked.length === 0) {
    return missingAnswer(core, caller, view, q, best, scored)
  }
  const chosen = scored.filter(
    (one) => one.part >= best.part && (best.hit.kind !== 'node' || one.hit.node === best.hit.node)
  )
  return answer(core, caller, view, best, chosen)
}

const rank = (one: Scored): number => one.part * 10 + one.hit.close + one.hit.score

function score(core: Core, view: View, hit: Found, asked: string[], given: string[]): Scored {
  const names = pathRefs(core, view, hit.node!).map((step) => step.name)
  const known = [...content(`${names.join(' ')} ${hit.title} ${hit.body.slice(0, 5000)}`), ...given]
  const missing = asked.filter((word) => !known.some((other) => alike(word, other)))
  return { hit, missing, part: asked.length === 0 ? 0 : 1 - missing.length / asked.length }
}

function answer(
  core: Core,
  caller: Caller,
  view: View,
  best: Scored,
  chosen: Scored[]
): KnowledgeAnswer {
  const owner = reader(caller) === OWNER
  const used: KnowledgeAnswer['used'] = []
  const says: string[] = []
  const nodes = new Set<number>()
  const say = (node: number, fact: ReturnType<typeof toFact> | null, text: string): void => {
    const uid = core.memory.nodes.get(node)!.uid
    if (used.length < MOST_USED && !used.some((one) => one.text === text && one.node === uid)) {
      used.push({ node: uid, fact: fact?.id ?? null, text, source: fact?.source ?? null })
      says.push(text)
      nodes.add(node)
    }
  }
  const main = core.view(caller)
  for (const { hit } of best.hit.kind === 'node' ? [best, ...chosen] : chosen) {
    if (hit.kind === 'fact') {
      const row = core.store.get('select * from fact where id=?', hit.ref)!
      say(hit.node!, forReader(owner, toFact(core, row)), row.text)
    } else if (hit.kind === 'file') {
      say(hit.node!, null, `${hit.title}: ${short(hit.body, 200)}`)
    } else if (hit.node === best.hit.node) {
      const seen = view.spots.has(hit.node!) ? view : main
      const kids = (seen.kids.get(hit.node!) ?? []).map((id) => core.memory.nodes.get(id)!.name)
      const name = core.memory.nodes.get(hit.node!)!.name
      if (kids.length > 0) {
        say(hit.node!, null, `${name}: ${kids.slice(0, 20).join(', ')}.`)
      }
      if (hit.body) {
        say(hit.node!, null, short(hit.body, 400))
      }
      factsOf(core, caller, hit.node!)
        .slice(0, 4)
        .forEach((fact) => say(hit.node!, fact, fact.text))
      if (used.length === 0) {
        const path = pathRefs(core, seen, hit.node!).map((step) => step.name)
        say(
          hit.node!,
          null,
          `${name} is in the tree at ${path.join(' › ')}. Nothing more is written there.`
        )
      }
    }
  }
  return {
    ...EMPTY,
    kind: 'answer',
    text: says.join('\n'),
    used,
    light: lightOf(
      core,
      view,
      [...nodes].filter((id) => view.spots.has(id))
    )
  }
}

/** Says what is there and what is not, and leaves the open question for the night worker. */
function missingAnswer(
  core: Core,
  caller: Caller,
  view: View,
  q: string,
  best: Scored | null,
  scored: Scored[]
): KnowledgeAnswer {
  const near = [...new Set(scored.filter((one) => one.part > 0).map((one) => one.hit.node!))]
  const nearest: KnowledgeCard[] = near.slice(0, 5).map((id) => card(core, caller, view, id))
  if (caller.how === 'screen' && reader(caller) === OWNER && content(q).length > 0) {
    core.change(caller, { what: 'ask.gap' }, () =>
      putJob(core, {
        kind: 'gap',
        key: `gap:${nameKey(q).slice(0, 200)}`,
        nodes: near.slice(0, 5),
        text: q
      })
    )
  }
  const name = best && best.part > 0 ? core.memory.nodes.get(best.hit.node!)!.name : null
  const text = name
    ? `${name} is in the tree, but nothing there says "${best!.missing.join(' ')}".`
    : 'The tree does not know this yet.'
  return { ...EMPTY, kind: 'not_in_tree', text, nearest }
}
