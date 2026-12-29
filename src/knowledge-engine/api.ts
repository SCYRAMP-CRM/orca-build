import * as access from './access.ts'
import { check, type CheckParams } from './already.ts'
import { ask } from './ask.ts'
import * as attach from './attach.ts'
import { card, ref } from './cards.ts'
import { WORKER, reader, type Caller, type Core } from './core.ts'
import * as entries from './entries.ts'
import { exportAll } from './export.ts'
import { KnowledgeFault, badRequest, forbidden } from './fault.ts'
import * as facts from './facts.ts'
import * as links from './links.ts'
import { MAIN } from './memory.ts'
import type { Row } from './store.ts'
import * as upkeep from './node-upkeep.ts'
import { lookup } from './lookup.ts'
import * as nodes from './nodes.ts'
import * as page from './node-page.ts'
import * as questions from './questions.ts'
import * as saved from './saved.ts'
import { search } from './search.ts'
import * as structures from './structures.ts'
import * as suggest from './suggest.ts'
import * as tree from './tree-reads.ts'
import { undo } from './undo.ts'
import * as versions from './versions.ts'
import * as work from './work.ts'

// oxlint-disable-next-line typescript/no-explicit-any -- what came over HTTP; every method checks the fields it uses.
type Params = any
type Vector = Int8Array | null
type Method = {
  run: (core: Core, caller: Caller, params: Params, vector: Vector) => unknown
  /** The text whose meaning is needed before the method runs. */
  means?: (params: Params) => unknown
  /** Who besides the owner: 'people' of the CRM, the 'worker', or both. */
  open: 'all' | 'people' | 'worker' | 'owner'
}
const all = (run: Method['run'], means?: Method['means']): Method => ({ run, means, open: 'all' })
const people = (run: Method['run']): Method => ({ run, open: 'people' })
const worker = (run: Method['run']): Method => ({ run, open: 'worker' })
const owner = (run: Method['run'], means?: Method['means']): Method => ({
  run,
  means,
  open: 'owner'
})

export const METHODS: Record<string, Method> = {
  'structure.list': people((c, w, p) => structures.list(c, w, String(p.meName ?? w.who))),
  'structure.create': people(structures.create),
  'structure.use': people(structures.use),
  'structure.takeBranch': people(structures.takeBranch),
  'structure.compare': people(structures.compare),
  'tree.open': all(openTree),
  'tree.path': all(tree.path),
  'tree.reveal': all(tree.reveal),
  'tree.unplaced': all(tree.unplaced),
  'node.get': all(page.get),
  'node.section': all(page.section),
  'node.byKey': worker(byKey),
  'node.add': all(once('node', nodes.add), (p) => p.name),
  'node.edit': all(nodes.edit),
  'node.move': people(nodes.moveNode),
  'node.fine': people(upkeep.fine),
  'node.unplace': people(upkeep.unplace),
  'node.retire': all(upkeep.retire),
  'node.merge': all(upkeep.merge),
  check: all(
    (c, w, p: CheckParams, v) => check(c, w, p, v),
    (p) => p.text
  ),
  'fact.add': all(once('fact', facts.factAdd), (p) => p.text),
  'fact.end': all(facts.factEnd),
  'fact.replace': all(facts.factReplace),
  'link.add': all(links.add),
  'link.remove': all(links.remove),
  'attach.add': all(once('attach', attach.add)),
  'attach.decide': people(attach.decide),
  'attach.end': worker(attach.end),
  'file.put': all(attach.filePut),
  'file.read': all(attach.fileRead),
  search: all(search, (p) => (p.typing ? null : p.q)),
  ask: all(ask, (p) => p.q),
  lookup: all(
    (c, w, p, v) => lookup(c, w, p, v),
    (p) => p.q
  ),
  'question.note': owner(questions.note, (p) => p.q),
  'question.list': owner(questions.list),
  'question.check': owner(questions.preview, (p) => p.q || p.text),
  'question.answer': owner(questions.answer, (p) => p.q || p.text),
  'question.drop': owner(questions.drop),
  'version.list': all(versions.list),
  'version.save': people(versions.save),
  'version.compare': all(versions.compare),
  'version.back': people(versions.back),
  undo: people(undo),
  'suggest.list': owner(suggest.list),
  'suggest.decide': owner(suggest.decide),
  'suggest.add': worker(suggest.add),
  'notice.list': owner(suggest.noticeList),
  'notice.done': owner(suggest.noticeDone),
  'notice.add': worker(suggest.noticeAdd),
  'changes.after': all(changesAfter),
  'saved.add': worker(once('node', saved.addSaved)),
  'saved.run': all(saved.runSaved),
  'access.list': owner(access.list),
  'access.grant': owner(access.grant),
  'access.revoke': owner(access.revoke),
  export: owner((c, w) => exportAll(c, w)),
  'entries.state': worker((c, _w, p) => entries.state(c, p)),
  'entries.log': worker(entries.log),
  'entries.put': worker(entries.putMany),
  'entries.ids': worker(entries.ids),
  'entries.changes': worker((c, _w, p) => entries.changes(c, p)),
  'work.next': worker((c, _w, p) => work.next(c, p)),
  'work.done': worker((c, _w, p) => work.done(c, p)),
  'work.use': worker((c, _w, p) => work.use(c, p)),
  'main.apply': worker(work.apply),
  many: worker(many)
}

export type Embed = (text: string) => Promise<Vector>

export async function call(
  core: Core,
  caller: Caller,
  name: string,
  params: Params,
  embed: Embed
): Promise<unknown> {
  const method = Object.hasOwn(METHODS, name) ? METHODS[name] : undefined
  if (!method) {
    throw badRequest('There is no such call.')
  }
  if (params === null || typeof params !== 'object' || Array.isArray(params)) {
    throw badRequest('Send the values as an object.')
  }
  allowed(caller, method)
  const text = method.means?.(params)
  const vector = typeof text === 'string' && text.trim() !== '' ? await embed(text) : null
  return method.run(core, caller, params, vector)
}

function allowed(caller: Caller, method: Method): void {
  const isOwner = caller.who === 'owner'
  if (
    caller.who === WORKER
      ? method.open === 'people' || method.open === 'owner'
      : !isOwner && (method.open === 'worker' || method.open === 'owner')
  ) {
    throw forbidden()
  }
}

function openTree(core: Core, caller: Caller, params: Params) {
  const out = tree.open(core, caller, params)
  if (caller.who !== WORKER) {
    return out
  }
  const places = core.memory.main.places
  return {
    ...out,
    cards: out.cards.map((one) => ({
      ...one,
      byPerson: places.get(core.memory.byUid.get(one.id)!)?.hand === true
    }))
  }
}

type Part = 'node' | 'fact' | 'attach'

/** Sending the same key again gives back what the first call made. */
function once(part: Part, run: Method['run']): Method['run'] {
  return (core, caller, params, vector) => {
    if (params.key === undefined || caller.who !== WORKER) {
      return run(core, caller, params, vector)
    }
    const key = `${part}:${core.text(params.key, 'key', 300)}`
    const old = core.store.get('select id from made_by_key where key=?', key)
    if (old && !(part === 'attach' && linkEnded(core, old.id))) {
      return again(core, caller, part, old.id, params)
    }
    return core.change(caller, { what: `${part}.add` }, () => {
      const out = run(core, caller, params, vector) as Row
      const uid = out.card?.id ?? out.fact?.id ?? out.item?.id
      if (uid) {
        const { id } = core.store.get(`select id from ${part} where uid=?`, uid)!
        core.store.run(
          'insert or replace into made_by_key(key, part, id) values (?,?,?)',
          key,
          part,
          id
        )
      }
      return out
    })
  }
}

const linkEnded = (core: Core, id: number): boolean =>
  core.store.get('select until_n from attach where id=?', id)?.until_n !== null

function again(core: Core, caller: Caller, part: Part, id: number, params: Params) {
  if (part === 'attach') {
    const row = core.store.get('select * from attach where id=?', id)!
    core.change(caller, { what: 'attach.renew' }, (_n, at) => attach.renew(core, row, params, at))
  }
  const same = { result: 'added' as const, change: core.lastChange() }
  if (part === 'node') {
    const node = core.node(caller, core.memory.nodes.get(id)!.uid)
    return { ...same, card: card(core, caller, core.view(caller), node.id) }
  }
  if (part === 'fact') {
    return {
      ...same,
      fact: facts.toFact(core, core.store.get('select * from fact where id=?', id)!)
    }
  }
  return { ...same, item: attach.itemOf(core, id) }
}

function byKey(core: Core, _caller: Caller, params: { keys: string[] }) {
  const found: { key: string; id: string }[] = []
  for (const key of params.keys ?? []) {
    const row = core.store.get('select id from made_by_key where key=?', `node:${key}`)
    if (row) {
      found.push({ key, id: ref(core, row.id).id })
    }
  }
  return { found }
}

const MOST_CALLS = 500
const NOT_IN_MANY = new Set(['many', 'export', 'file.put', 'file.read'])

/** Many small calls as one write. A call that fails leaves nothing behind, the others stand. */
function many(core: Core, caller: Caller, params: { calls: { method: string; params: Params }[] }) {
  if (!Array.isArray(params.calls) || params.calls.length > MOST_CALLS) {
    throw badRequest(`At most ${MOST_CALLS} calls at once.`)
  }
  return core.change(caller, { what: 'many' }, () => ({
    results: params.calls.map((one) => {
      try {
        const method = Object.hasOwn(METHODS, one.method) ? METHODS[one.method] : undefined
        if (!method || NOT_IN_MANY.has(one.method)) {
          throw badRequest('This call cannot be sent in many.')
        }
        allowed(caller, method)
        return { data: core.attempt(() => method.run(core, caller, one.params ?? {}, null)) }
      } catch (error) {
        if (error instanceof KnowledgeFault) {
          return { error: { code: error.code, message: error.message } }
        }
        throw error
      }
    })
  }))
}

/** A structure without nodes means: too much changed or the engine is new, load it again. */
function changesAfter(core: Core, caller: Caller, params: { change: number }) {
  const from = Number(params.change) || 0
  const last = core.lastChange()
  const own = (id: number): boolean =>
    id === MAIN || core.memory.structures.get(id)?.owner === caller.who
  const uid = (id: number): string => core.memory.structures.get(id)!.uid
  if (from >= last) {
    return { change: last, nodes: [], structures: [] }
  }
  if (!core.recent[0] || core.recent[0].n > from + 1) {
    return {
      change: last,
      nodes: [],
      structures: [...core.memory.structures.keys()].filter(own).map(uid)
    }
  }
  const nodesSeen = new Set<number>()
  const kinds = new Set<number>()
  for (let i = core.recent.length - 1; i >= 0 && core.recent[i]!.n > from; i--) {
    const { nodes: changed, structures: of } = core.recent[i]!
    if (of.size === 0 || [...of].some(own)) {
      changed.forEach((id) => nodesSeen.add(id))
    }
    ;[...of].filter(own).forEach((id) => kinds.add(id))
  }
  return {
    change: last,
    nodes: [...nodesSeen]
      .filter((id) => core.memory.right(reader(caller), id) > 0)
      .map((id) => core.memory.nodes.get(id)!.uid),
    structures: [...kinds].map(uid)
  }
}
