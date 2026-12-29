import { rootsOf } from './ask-words.ts'
import { type Caller, type Core } from './core.ts'
import { badRequest, notFound } from './fault.ts'
import { putJob } from './jobs.ts'
import { type Row } from './store.ts'
import { clamp } from './tree-reads.ts'
import { nameKey } from './words.ts'
import { answerOf, asked, insert, ownerOnly, shown, type Vector } from './questions-row.ts'
import { like, sameQuestion, topics } from './questions-match.ts'

const MOST_WORDINGS = 12

/** An answered question asked again in other words has its answer already. */
export function answeredLike(core: Core, q: string, vector: Vector) {
  const row = like(core, q, vector)
  const fact = row && answerOf(core, row)
  return fact
    ? { node: fact.node as number, text: fact.text as string, fact: fact.id as number }
    : null
}

export type NoteParams = { q: string; from?: string }

/** Asked and not answered. The same question again, also in other words, only counts one more. */
export function note(core: Core, caller: Caller, params: NoteParams, vector: Vector) {
  ownerOnly(caller)
  const q = core.text(params.q, 'q', 500).replace(/\s+/g, ' ')
  const from = asked(params.from)
  if (q === '') {
    throw badRequest('The question is empty.')
  }
  const old = like(core, q, vector)
  return core.change(caller, { what: 'question.note' }, (_n, at) => {
    const row = old ? again(core, old, q, from, at) : insert(core, q, from, 1, vector, at)
    if (!answerOf(core, row)) {
      // The overnight worker looks for the answer in the records and files.
      putJob(core, { kind: 'gap', key: `gap:${nameKey(row.text).slice(0, 200)}`, text: row.text })
    }
    return { question: shown(core, row), known: old !== null }
  })
}

function again(core: Core, old: Row, q: string, from: string, at: number): Row {
  const wordings = JSON.parse(old.wordings) as string[]
  const fresh = !wordings.some((one) => nameKey(one) === nameKey(q))
  core.store.run(
    'update question set times=times+1, last_at=?, asked_in=?, wordings=? where id=?',
    at,
    from,
    JSON.stringify(fresh ? [...wordings, q].slice(-MOST_WORDINGS) : wordings),
    old.id
  )
  return core.store.get('select * from question where id=?', old.id)!
}

export type ListParams = { state?: 'open' | 'answered'; q?: string; limit?: number; after?: string }

/** Open ones: the most asked first. Answered ones: the newest answer first. */
export function list(core: Core, caller: Caller, params: ListParams) {
  ownerOnly(caller)
  const limit = clamp(params.limit, 1, 200, 50)
  const all = core.store
    .all("select * from question where state<>'dropped'")
    .map((row) => shown(core, row))
  const looking = params.q ? topics(core, core.text(params.q, 'q', 500)).map((one) => one) : []
  const state = params.state ?? 'open'
  const wanted = all
    .filter((one) => one.state === state)
    .filter((one) => {
      const roots = rootsOf(`${one.wordings.join(' ')} ${one.answer ?? ''} ${one.node?.name ?? ''}`)
      return looking.every((x) =>
        [x.word, ...x.also].some(
          (word) =>
            roots.has(word) || (word === x.word && [...roots].some((root) => root.startsWith(word)))
        )
      )
    })
    .sort((a, b) =>
      state === 'open'
        ? b.times - a.times || b.lastAt.localeCompare(a.lastAt)
        : b.fact!.source.at.localeCompare(a.fact!.source.at) || b.id.localeCompare(a.id)
    )
  const from = params.after ? wanted.findIndex((one) => one.id === params.after) + 1 : 0
  const questions = wanted.slice(from, from + limit)
  return {
    questions,
    next: from + limit < wanted.length ? questions.at(-1)!.id : null,
    open: all.filter((one) => one.state === 'open').length,
    answered: all.filter((one) => one.state === 'answered').length
  }
}

/** Not worth an answer. Asked again it comes back as a new one. */
export function drop(core: Core, caller: Caller, params: { id: string }) {
  ownerOnly(caller)
  const row = core.store.get(
    "select * from question where uid=? and state<>'dropped'",
    String(params.id)
  )
  if (!row) {
    throw notFound('This question is no longer there.')
  }
  return core.change(caller, { what: 'question.drop' }, (n) => {
    core.store.run("update question set state='dropped' where id=?", row.id)
    core.store.run(
      "update job set state='done' where key=?",
      `gap:${nameKey(row.text).slice(0, 200)}`
    )
    return { change: n }
  })
}

export { answer, preview, type AnswerParams } from './questions-answer.ts'
export { sameQuestion }
