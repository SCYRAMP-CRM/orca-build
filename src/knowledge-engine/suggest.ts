import { createHash } from 'node:crypto'
import type { KnowledgeRef } from '../shared/knowledge/knowledge-types.ts'
import { ref } from './cards.ts'
import type { Caller, Core } from './core.ts'
import { addFact, type FactInput } from './facts.ts'
import { badRequest, notFound } from './fault.ts'
import { MAIN } from './memory.ts'
import * as links from './links.ts'
import { merge } from './node-upkeep.ts'
import { moveNode } from './nodes.ts'
import { iso, newUid, type Row } from './store.ts'
import { carryOutQuestion, choice } from './suggest-question.ts'
import { apply, type ApplyParams } from './work.ts'

const KINDS = new Set(['place', 'move', 'group', 'merge', 'fact', 'link', 'question'])
const MOST_NOTICES = 7

type AddParams = {
  kind: string
  text: string
  why: string
  sure: number
  nodes: string[]
  payload: Row
}

const refsOf = (core: Core, json: string): KnowledgeRef[] =>
  (JSON.parse(json) as number[]).map((id) => ref(core, id))

const idsOf = (core: Core, caller: Caller, uids: string[]): string =>
  JSON.stringify((uids ?? []).map((uid) => core.node(caller, uid).id))

/** The same idea is not brought again once it was refused. */
export function add(core: Core, caller: Caller, params: AddParams) {
  if (!KINDS.has(params.kind) || !params.payload || typeof params.payload !== 'object') {
    throw badRequest('Unknown kind of suggestion.')
  }
  const { source: _, ...idea } = params.payload
  const key = createHash('sha1')
    .update(`${params.kind} ${JSON.stringify(idea)}`)
    .digest('hex')
  const old = core.store.get('select uid, state from suggestion where key=? order by id desc', key)
  if (old) {
    return old.state === 'refused' ? { id: null, refusedBefore: true } : { id: old.uid }
  }
  return core.change(caller, { what: 'suggest.add' }, (_n, at) => {
    const uid = newUid('g')
    core.store.run(
      'insert into suggestion(uid, kind, text, why, sure, nodes, payload, key, by, at) values (?,?,?,?,?,?,?,?,?,?)',
      uid,
      params.kind,
      core.text(params.text, 'text', 2000),
      core.text(params.why, 'why', 2000),
      Math.min(1, Math.max(0, Number(params.sure) || 0)),
      idsOf(core, caller, params.nodes),
      JSON.stringify(params.payload),
      key,
      caller.who,
      at
    )
    return { id: uid }
  })
}

const shown = (core: Core, row: Row) => ({
  id: row.uid,
  kind: row.kind,
  text: row.text,
  why: row.why,
  sure: row.sure,
  nodes: refsOf(core, row.nodes),
  at: iso(row.at)
})

export function list(core: Core, caller: Caller, params: { state?: string }) {
  core.ownerOnly(caller)
  const rows = core.store.all(
    'select * from suggestion where state=? order by sure desc, id desc limit 500',
    params.state ?? 'open'
  )
  return { suggestions: rows.map((row) => shown(core, row)) }
}

export function decide(
  core: Core,
  caller: Caller,
  params: { id: string; accept: boolean; only?: string[]; choose?: number }
) {
  core.ownerOnly(caller)
  const row = core.store.get(
    "select * from suggestion where uid=? and state='open'",
    String(params.id)
  )
  if (!row) {
    throw notFound('This suggestion is already decided.')
  }
  const title = row.text.slice(0, 200)
  const payload = JSON.parse(row.payload)
  // A question is answered with the sentence that is right; the tree's own sentence being right changes nothing.
  const picked = params.accept && row.kind === 'question' ? choice(payload, params.choose) : null
  return core.change(caller, { what: 'suggest.decide', title }, (n, at) => {
    const state = params.accept && picked !== 0 ? 'accepted' : 'refused'
    core.store.run('update suggestion set state=? where id=?', state, row.id)
    if (picked === 1) {
      carryOutQuestion(core, caller, payload, row.sure, n, at)
    } else if (params.accept && picked === null) {
      carryOut(core, caller, row.kind, payload, params.only, n, at)
    }
    return { change: n }
  })
}

function carryOut(
  core: Core,
  caller: Caller,
  kind: string,
  payload: Row,
  only: string[] | undefined,
  n: number,
  at: number
): void {
  if (kind === 'place' || kind === 'move') {
    moveNode(core, caller, { id: payload.id, parent: payload.parent, structure: 'main' })
  } else if (kind === 'group') {
    const plan = payload as ApplyParams
    const moves = (plan.moves ?? []).filter((move) => !only || only.includes(move.id))
    const { refused } = apply(core, caller, { ...plan, title: plan.title ?? 'New group', moves })
    if (refused.length > 0) {
      throw badRequest(refused[0]!.why)
    }
  } else if (kind === 'merge') {
    merge(core, caller, { id: payload.id, into: payload.into })
  } else if (kind === 'link') {
    links.add(core, caller, payload as Parameters<typeof links.add>[2])
  } else if (kind === 'fact') {
    addFact(core, caller, core.node(caller, payload.node).id, payload as FactInput, n, at)
  }
}

export function noticeAdd(
  core: Core,
  caller: Caller,
  params: { text: string; nodes: string[]; action: string }
) {
  if (params.action !== 'look' && params.action !== 'answer') {
    throw badRequest('The action is look or answer.')
  }
  const start = new Date().setHours(0, 0, 0, 0)
  if (core.store.get('select count(*) c from notice where at>=?', start)!.c >= MOST_NOTICES) {
    throw badRequest(`At most ${MOST_NOTICES} lines a day.`)
  }
  return core.change(caller, { what: 'notice.add' }, (_n, at) => {
    const uid = newUid('m')
    core.store.run(
      'insert into notice(uid, text, nodes, action, at) values (?,?,?,?,?)',
      uid,
      core.text(params.text, 'text', 500),
      idsOf(core, caller, params.nodes),
      params.action,
      at
    )
    return { id: uid }
  })
}

export function noticeList(core: Core, caller: Caller) {
  core.ownerOnly(caller)
  const rows = core.store.all("select * from notice where state='open' order by id desc limit 50")
  return {
    notices: rows.map((row) => ({
      id: row.uid,
      text: row.text,
      nodes: refsOf(core, row.nodes),
      action: row.action,
      at: iso(row.at)
    }))
  }
}

export function noticeDone(core: Core, caller: Caller, params: { id: string }) {
  core.ownerOnly(caller)
  return core.change(caller, { what: 'notice.done', structure: MAIN }, (n) => {
    core.store.run("update notice set state='done' where uid=?", String(params.id))
    return { change: n }
  })
}
