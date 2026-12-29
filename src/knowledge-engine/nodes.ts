import type { KnowledgeCheck, KnowledgeRel } from '../shared/knowledge/knowledge-types.ts'
import { check, checkName } from './already.ts'
import { card } from './cards.ts'
import { ADD, EDIT, VIEW, WORKER, reader, type Caller, type Core } from './core.ts'
import { putNodeDoc } from './docs.ts'
import { badRequest, forbidden } from './fault.ts'
import { addFact, touch, type SourceInput } from './facts.ts'
import { putJob } from './jobs.ts'
import { MAIN, OWNER, toNode, type NodeRow, type StructureRow } from './memory.ts'
import { move, placeNew, type After } from './places.ts'
import { newUid } from './store.ts'
import { nameKey } from './words.ts'

const KIND = /^[a-z][a-z_-]{0,30}$/

export function newNode(
  core: Core,
  caller: Caller,
  name: string,
  kind: string,
  n: number,
  at: number
): number {
  const uid = newUid('n')
  const id = core.store.run(
    'insert into node(uid, name, key, kind, by, at, changed_at, n) values (?,?,?,?,?,?,?,?)',
    uid,
    name,
    nameKey(name),
    kind,
    caller.who,
    at,
    at,
    n
  )
  core.memory.setNode(toNode(core.store.get('select * from node where id=?', id)!))
  core.note(id)
  return id
}

export type NodePatch = Partial<{
  name: string
  note: string
  kind: string
  others: string[]
  private: boolean
  state: NodeRow['state']
  mergedInto: number | null
}>

/** The one way to change a node: what it was before is kept, so it can be read and brought back. */
export function patchNode(core: Core, id: number, patch: NodePatch, n: number, at: number): void {
  const row = core.store.get('select * from node where id=?', id)!
  const others = otherNames(core, id)
  core.store.run(
    'insert or ignore into node_was(node, n, name, note, kind, others, private, state, merged_into) values (?,?,?,?,?,?,?,?,?)',
    id,
    n,
    row.name,
    row.note,
    row.kind,
    JSON.stringify(others),
    row.private,
    row.state,
    row.merged_into
  )
  const name = patch.name ?? row.name
  core.store.run(
    'update node set name=?, key=?, note=?, kind=?, private=?, state=?, merged_into=? where id=?',
    name,
    nameKey(name),
    patch.note ?? row.note,
    patch.kind ?? row.kind,
    (patch.private ?? row.private === 1) ? 1 : 0,
    patch.state ?? row.state,
    patch.mergedInto === undefined ? row.merged_into : patch.mergedInto,
    id
  )
  if (patch.others) {
    core.store.run('delete from other_name where node=?', id)
    for (const other of patch.others) {
      if (nameKey(other) !== '' && nameKey(other) !== nameKey(name)) {
        core.store.run(
          'insert or ignore into other_name(node, name, key) values (?,?,?)',
          id,
          other,
          nameKey(other)
        )
      }
    }
  }
  const now = toNode(core.store.get('select * from node where id=?', id)!)
  core.memory.setNode(now)
  if (now.state !== row.state || (row.private === 1) !== now.private) {
    core.memory.shape++
  }
  touch(core, id, at)
  putNodeDoc(core, id)
}

export function otherNames(core: Core, id: number): string[] {
  return core.store.all('select name from other_name where node=?', id).map((row) => row.name)
}

function nameOf(core: Core, value: unknown): string {
  const name = core.text(value, 'name', 300).replace(/\s+/g, ' ')
  if (name === '') {
    throw badRequest('The name is empty.')
  }
  return name
}

export type AddParams = {
  structure?: string
  name: string
  parent: string | null
  after?: After
  rel?: KnowledgeRel
  kind?: string
  note?: string
  facts?: string[]
  anyway?: boolean
  source?: SourceInput
  question?: string
}

export function add(
  core: Core,
  caller: Caller,
  params: AddParams,
  vector: Int8Array | null,
  extra?: (id: number, at: number) => void
) {
  const structure = writable(core, caller, params.structure)
  const parent = parentOf(core, caller, params.parent, ADD)
  const name = nameOf(core, params.name)
  const facts = (params.facts ?? []).map((text) => core.text(text, 'fact', 20_000)).filter(Boolean)
  const checked = checkAll(core, caller, params, name, facts, vector)
  if (checked && !params.anyway) {
    return { result: 'check' as const, check: checked }
  }
  const kind = params.kind && KIND.test(params.kind) ? params.kind : 'thing'
  return core.change(
    caller,
    { what: 'node.add', structure: structure.id, title: name },
    (n, at) => {
      const id = newNode(core, caller, name, kind, n, at)
      placeNew(core, caller, structure, id, parent, { after: params.after, rel: params.rel }, n)
      if (params.note) {
        core.store.run('update node set note=? where id=?', core.text(params.note, 'note'), id)
      }
      putNodeDoc(core, id)
      for (const text of facts) {
        addFact(core, caller, id, { text, source: params.source }, n, at)
      }
      if (checked) {
        doubleJob(core, id, checked)
      }
      extra?.(id, at)
      return {
        result: 'added' as const,
        card: card(core, caller, core.view(caller, structure), id),
        change: n
      }
    }
  )
}

function checkAll(
  core: Core,
  caller: Caller,
  params: AddParams,
  name: string,
  facts: string[],
  vector: Int8Array | null
): KnowledgeCheck | null {
  const byName = checkName(core, caller, { ...params, text: name }, vector)
  if (byName.verdict !== 'new') {
    return byName
  }
  for (const text of facts) {
    const byFact = check(core, caller, { structure: params.structure, text, as: 'fact' }, null)
    if (byFact.verdict === 'same' || byFact.verdict === 'contradiction') {
      return byFact
    }
  }
  return null
}

/** Added although something like it is there: the night worker looks at the pair. */
export function doubleJob(core: Core, node: number, checked: KnowledgeCheck): void {
  const others = checked.found.map((found) => core.memory.byUid.get(found.node.id)!)
  putJob(core, {
    kind: 'double',
    key: `double:${node}`,
    nodes: [...new Set([node, ...others])],
    text: 'Added although something like it is in the tree.'
  })
}

export function writable(core: Core, caller: Caller, uid: unknown): StructureRow {
  const structure = core.structure(caller, uid)
  if (structure.kind !== 'main' && structure.owner !== caller.who) {
    throw forbidden()
  }
  return structure
}

export function parentOf(core: Core, caller: Caller, uid: string | null, need: number): number {
  if (uid === null || uid === undefined) {
    if (reader(caller) !== OWNER && need > VIEW) {
      throw forbidden('Choose a node to put it under.')
    }
    return 0
  }
  return core.node(caller, uid, need).id
}

export function edit(
  core: Core,
  caller: Caller,
  params: {
    id: string
    structure?: string
    name?: string
    note?: string
    kind?: string
    otherNames?: string[]
    private?: boolean
  }
) {
  const node = core.node(caller, params.id, EDIT)
  if (params.private !== undefined) {
    core.ownerOnly(caller)
  }
  if (params.note !== undefined && caller.who === WORKER) {
    const row = core.store.get('select note from node where id=?', node.id)!
    if (row.note !== '' && node.by !== WORKER) {
      throw forbidden('A person wrote this note. Suggest the change instead.')
    }
  }
  if (params.kind !== undefined && !KIND.test(params.kind)) {
    throw badRequest('Unknown kind.')
  }
  return core.change(caller, { what: 'node.edit', title: node.name }, (n, at) => {
    patchNode(
      core,
      node.id,
      {
        name: params.name === undefined ? undefined : nameOf(core, params.name),
        note: params.note === undefined ? undefined : core.text(params.note, 'note'),
        kind: params.kind,
        others: params.otherNames?.map((name) => nameOf(core, name)),
        private: params.private
      },
      n,
      at
    )
    const view = core.view(caller, core.structure(caller, params.structure))
    return { card: card(core, caller, view, node.id), change: n }
  })
}

export function moveNode(
  core: Core,
  caller: Caller,
  params: {
    structure?: string
    id: string
    parent: string | null
    after?: After
    rel?: KnowledgeRel
  }
) {
  const structure = writable(core, caller, params.structure)
  const main = structure.id === MAIN
  const node = core.node(caller, params.id, main ? EDIT : VIEW)
  const parent = main
    ? parentOf(core, caller, params.parent, ADD)
    : parentOf(core, caller, params.parent, VIEW)
  return core.change(
    caller,
    { what: 'node.move', structure: structure.id, title: node.name },
    (n, at) => {
      move(core, caller, structure, node.id, parent, params, n)
      if (main) {
        touch(core, node.id, at)
      }
      const view = core.view(caller, structure)
      return { cards: [card(core, caller, view, node.id)], change: n }
    }
  )
}
