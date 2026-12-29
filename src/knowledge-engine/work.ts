import type { KnowledgeRel } from '../shared/knowledge/knowledge-types.ts'
import type { Caller, Core } from './core.ts'
import { putNodeDoc } from './docs.ts'
import { KnowledgeFault, badRequest, notFound } from './fault.ts'
import { MAIN, OWNER } from './memory.ts'
import { newNode, otherNames, patchNode } from './nodes.ts'
import { move, placeNew, type After } from './places.ts'
import { putVersion } from './versions.ts'
import { clamp } from './tree-reads.ts'

const DAILY_TOKENS = 400_000

export function next(core: Core, params: { limit?: number }) {
  const rows = core.store.all(
    "select * from job where state='open' order by rank, id limit ?",
    clamp(params.limit, 1, 200, 20)
  )
  return {
    jobs: rows.map((row) => ({
      id: row.uid,
      kind: row.kind,
      nodes: (JSON.parse(row.nodes) as number[]).map((id) => core.memory.nodes.get(id)!.uid),
      entries: JSON.parse(row.entries),
      text: row.text
    })),
    open: core.store.get("select count(*) c from job where state='open'")!.c
  }
}

export function done(core: Core, params: { id: string; note?: string }) {
  const note = params.note ? core.text(params.note, 'note', 2000) : null
  const row = core.store.get('select id from job where uid=?', String(params.id))
  if (!row) {
    throw notFound('There is no such job.')
  }
  core.store.run("update job set state='done', note=? where id=?", note, row.id)
  return {}
}

export function limitOf(core: Core): number {
  return Number(
    core.store.get("select value from meta where key='daily_tokens'")?.value ?? DAILY_TOKENS
  )
}

export function use(core: Core, params: { model: string; tokensIn: number; tokensOut: number }) {
  const used = [params.tokensIn, params.tokensOut]
  if (!used.every((count) => Number.isInteger(count) && count >= 0)) {
    throw badRequest('Send whole numbers of tokens.')
  }
  const date = new Date()
  const day = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
  core.store.run(
    `insert into use_log(day, model, tokens_in, tokens_out) values (?,?,?,?)
     on conflict(day, model) do update set tokens_in=tokens_in+excluded.tokens_in, tokens_out=tokens_out+excluded.tokens_out`,
    day,
    core.text(params.model, 'model', 100),
    params.tokensIn,
    params.tokensOut
  )
  const spent = core.store.get(
    'select sum(tokens_in + tokens_out) t from use_log where day=?',
    day
  )!.t
  const left = Math.max(0, limitOf(core) - spent)
  return { left, stop: left === 0 }
}

export type ApplyParams = {
  title: string
  why?: string
  moves?: { id: string; parent: string | null; after?: After; rel?: KnowledgeRel }[]
  groups?: { key: string; name: string; parent: string | null }[]
  renames?: { id: string; name: string }[]
}

/** One night's work on Main is one change and one version, so one press takes it back. */
export function apply(core: Core, caller: Caller, params: ApplyParams) {
  const title = core.text(params.title, 'title', 200) || 'Tidied'
  const why = params.why ? core.text(params.why, 'why', 4000) : undefined
  return core.change(caller, { what: 'main.apply', structure: MAIN, title, why }, (n, at) => {
    const refused: { id: string; why: string }[] = []
    const made = new Map<string, number>()
    let moved = 0
    const parentOf = (uid: string | null): number =>
      uid === null ? 0 : (made.get(uid) ?? core.node(caller, uid).id)
    const attempt = (id: string, work: () => void): void => {
      try {
        work()
        moved++
      } catch (error) {
        if (!(error instanceof KnowledgeFault)) {
          throw error
        }
        refused.push({ id, why: error.message })
      }
    }
    for (const group of params.groups ?? []) {
      attempt(group.key, () => {
        const parent = parentOf(group.parent)
        const name = core.text(group.name, 'name', 300)
        const id = newNode(core, caller, name, 'group', n, at)
        placeNew(core, caller, core.memory.main, id, parent, {}, n)
        putNodeDoc(core, id)
        made.set(group.key, id)
      })
    }
    for (const one of params.moves ?? []) {
      attempt(one.id, () => {
        const id = core.node(caller, one.id).id
        if (caller.who !== OWNER && core.memory.main.places.get(id)?.hand) {
          throw new KnowledgeFault('forbidden', 'placed by a person')
        }
        move(core, caller, core.memory.main, id, parentOf(one.parent), one, n)
      })
    }
    for (const one of params.renames ?? []) {
      attempt(one.id, () => {
        const node = core.node(caller, one.id)
        const name = core.text(one.name, 'name', 300)
        if (name === '') {
          throw badRequest('The name is empty.')
        }
        patchNode(core, node.id, { name, others: [...otherNames(core, node.id), node.name] }, n, at)
      })
    }
    const version = putVersion(core, caller, MAIN, 0, { n, at }, { title, why, moved })
    return { version, change: n, refused }
  })
}
