import type { KnowledgeCheck } from '../shared/knowledge/knowledge-types.ts'
import { check } from './already.ts'
import { stem } from './ask-words.ts'
import { ref } from './cards.ts'
import { type Caller, type Core } from './core.ts'
import { REMOVED } from './clean.ts'
import { addFact, endFact, factRow, toFact, type SourceInput } from './facts.ts'
import { badRequest, notFound } from './fault.ts'
import { putJob } from './jobs.ts'
import { MAIN } from './memory.ts'
import * as nodes from './nodes.ts'
import { givesOrders, withoutQuestion } from './speak.ts'
import { type Row } from './store.ts'
import { nameKey, words } from './words.ts'
import { answerOf, insert, ownerOnly, shown, type Vector } from './questions-row.ts'
import { like, topics } from './questions-match.ts'

const HOME = 'Answers'
const HOME_KEY = 'node:answers'

export type AnswerParams = {
  id?: string
  q?: string
  text: string
  node?: string
  anyway?: boolean
  /** The fact this answer takes the place of. */
  replace?: string
  source?: SourceInput
}

/** Where an answer belongs: the thing named in the question, or the nearest one the check found. */
function placeOf(core: Core, caller: Caller, q: string, given: string | undefined): number | null {
  if (given) {
    return core.node(caller, given).id
  }
  const names = topics(core, q)
  const roots = new Set(names.map((one) => one.word))
  let best: { id: number; size: number } | null = null
  const view = core.view(caller)
  for (const { word } of names) {
    const rows = core.store.all(
      `select d.ref id, d.title from doc_words w join doc d on d.id=w.rowid
       where doc_words match ? and d.kind='node' limit 400`,
      `{title} : "${word.replace(/"/g, '')}"*`
    )
    for (const { id, title } of rows) {
      for (const name of String(title).split(' / ')) {
        const its = words(name).map(stem)
        if (
          its.every((one) => roots.has(one)) &&
          view.spots.has(id) &&
          its.length > (best?.size ?? 0)
        ) {
          best = { id, size: its.length }
        }
      }
    }
  }
  return best?.id ?? null
}

const sentenceOf = (q: string, text: string): string =>
  q ? `${q.replace(/[\s?.!]+$/, '')}? ${text}` : text

function read(core: Core, caller: Caller, params: AnswerParams) {
  ownerOnly(caller)
  const row = params.id
    ? core.store.get("select * from question where uid=? and state<>'dropped'", String(params.id))
    : null
  if (params.id && !row) {
    throw notFound('This question is no longer there.')
  }
  const q = row?.text ?? core.text(params.q ?? '', 'q', 500).replace(/\s+/g, ' ')
  const text = core.text(params.text, 'text', 20_000)
  if (text === '') {
    throw badRequest('The answer is empty.')
  }
  return { row, q, text }
}

/** What would happen: where it goes, and whether the library says it already or says otherwise. Writes nothing. */
export function preview(core: Core, caller: Caller, params: AnswerParams, vector: Vector) {
  const { row, q, text } = read(core, caller, params)
  const question = row ?? (q ? like(core, q, vector) : null)
  const old = question && answerOf(core, question)
  const place = placeOf(core, caller, `${q} ${q ? '' : text}`, params.node)
  const checked: KnowledgeCheck =
    old && nameKey(withoutQuestion(old.text)) !== nameKey(text)
      ? otherAnswer(core, old)
      : check(core, caller, { text: sentenceOf(q, text), as: 'fact' }, vector)
  return {
    q,
    text,
    place: place === null ? null : ref(core, place),
    /** Kept and shown, but never read aloud: it speaks to the assistant, or a password was taken out. */
    quiet: givesOrders(sentenceOf(q, text)) || text.includes(REMOVED),
    check:
      old && nameKey(withoutQuestion(old.text)) === nameKey(text)
        ? { ...otherAnswer(core, old), verdict: 'same' as const }
        : checked
  }
}

const otherAnswer = (core: Core, fact: Row): KnowledgeCheck => ({
  verdict: 'contradiction',
  sure: 0.95,
  by: 'rule',
  found: [
    {
      node: ref(core, fact.node),
      fact: fact.uid,
      text: withoutQuestion(fact.text),
      path: [],
      why: 'name'
    }
  ],
  place: null
})

/** The answer becomes an ordinary fact of the tree; the question only points at it. */
export function answer(core: Core, caller: Caller, params: AnswerParams, vector: Vector) {
  const { row, q, text } = read(core, caller, params)
  const seen = preview(core, caller, params, vector)
  const settled =
    seen.check.verdict === 'new' ||
    seen.check.verdict === 'unsure' ||
    seen.check.verdict === 'detail'
  if (!params.anyway && !params.replace && !settled) {
    return { result: 'check' as const, check: seen.check }
  }
  const old = params.replace ? factRow(core, caller, params.replace) : null
  const home =
    params.node || !old ? placeOf(core, caller, `${q} ${q ? '' : text}`, params.node) : old.node
  return core.change(caller, { what: 'question.answer', title: q || undefined }, (n, at) => {
    const node = home ?? answersNode(core, caller)
    const source = { ...params.source, kind: params.source?.kind ?? 'typed' }
    const id = addFact(core, caller, node, { text: sentenceOf(q, text), source }, n, at)
    if (old) {
      endFact(core, old, n, at, id)
    }
    if (home === null) {
      const uid = core.store.get('select uid from fact where id=?', id)!.uid
      putJob(core, {
        kind: 'place',
        key: `place:fact:${uid}`,
        nodes: [node],
        text: sentenceOf(q, text)
      })
    }
    let question = row ?? (q ? like(core, q, vector) : null)
    if (q) {
      question ??= insert(core, q, 'typed', 0, vector, at)
      core.store.run("update question set fact=?, state='open' where id=?", id, question.id)
      core.store.run(
        "update job set state='done' where key=?",
        `gap:${nameKey(question.text).slice(0, 200)}`
      )
      question = core.store.get('select * from question where id=?', question.id)!
    }
    return {
      result: 'added' as const,
      fact: toFact(core, core.store.get('select * from fact where id=?', id)!),
      node: ref(core, node),
      question: question ? shown(core, question) : null,
      change: n
    }
  })
}

/** One node for answers about nothing the tree has yet; the overnight worker finds them a home. */
function answersNode(core: Core, caller: Caller): number {
  const made = core.store.get('select id from made_by_key where key=?', HOME_KEY)
  if (made && core.memory.nodes.get(made.id)?.state === 'live') {
    return made.id
  }
  const out = nodes.add(
    core,
    caller,
    { name: HOME, parent: null, structure: 'main', kind: 'group', anyway: true },
    null
  )
  const uid = (out as { card: { id: string } }).card.id
  const id = core.memory.byUid.get(uid)!
  core.store.run(
    "insert or replace into made_by_key(key, part, id) values (?, 'node', ?)",
    HOME_KEY,
    id
  )
  core.note(id, MAIN)
  return id
}
