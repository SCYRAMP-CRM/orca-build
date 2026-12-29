import type { KnowledgeFigures } from '../shared/knowledge/knowledge-types.ts'
import { reader, type Caller, type Core } from './core.ts'
import { badRequest, notFound } from './fault.ts'
import { read, readSpan, run, type FiguresQuery } from './figures.ts'
import { OWNER } from './memory.ts'
import { add } from './nodes.ts'
import { words } from './words.ts'

type AddSaved = {
  key?: string
  name: string
  parent: string | null
  question: string
  query?: FiguresQuery
  structure?: string
}

/** A changing figure is kept as its question, so running it again gives today's answer. */
export function addSaved(core: Core, caller: Caller, params: AddSaved) {
  if (reader(caller) !== OWNER) {
    throw notFound()
  }
  const question = core.text(params.question, 'question', 500)
  const known = params.query ?? read(question)?.query
  if (!known) {
    throw badRequest('This question does not name records and a time.')
  }
  const { type, sum = null, where = {}, by = null } = known
  const query: FiguresQuery = { type, sum, where, by }
  run(core, { ...query, span: readSpan(words(question), new Date()).span }, params.name)
  return add(core, caller, { ...params, kind: 'saved', anyway: true }, null, (id) => {
    core.store.run(
      'insert into saved(node, question, query) values (?,?,?)',
      id,
      question,
      JSON.stringify(query)
    )
  })
}

export function runSaved(
  core: Core,
  caller: Caller,
  params: { node: string; refresh?: boolean }
): KnowledgeFigures {
  const node = core.node(caller, params.node)
  const row = core.store.get('select * from saved where node=?', node.id)
  if (!row || reader(caller) !== OWNER) {
    throw notFound('There is no saved question here.')
  }
  if (row.result && !params.refresh) {
    const changed = core.store.get(
      'select count(distinct rid) c from entry_change where type=? and at>?',
      JSON.parse(row.query).type,
      new Date(row.at).toISOString()
    )!.c
    return { ...JSON.parse(row.result), changedSince: changed }
  }
  const { span } = readSpan(words(row.question), new Date())
  const title = span ? `${node.name}, ${span.label}` : node.name
  const figures = run(core, { ...JSON.parse(row.query), span }, title)
  core.store.run(
    'update saved set result=?, at=? where node=?',
    JSON.stringify(figures),
    Date.now(),
    node.id
  )
  return { ...figures, changedSince: 0 }
}
