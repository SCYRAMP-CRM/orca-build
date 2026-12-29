import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { copyFile, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import type {
  KnowledgeItem,
  KnowledgeItemRef,
  KnowledgeSection
} from '../shared/knowledge/knowledge-types.ts'
import { ADD, EDIT, WORKER, reader, type Caller, type Core } from './core.ts'
import { dropDoc, putDoc } from './docs.ts'
import { badRequest, forbidden, notFound } from './fault.ts'
import { touch } from './facts.ts'
import { OWNER } from './memory.ts'
import { iso, isoOrNull, newUid, type Row } from './store.ts'

const SECTIONS = new Set(['documents', 'tasks', 'reports', 'files', 'crm', 'steps', 'history'])
const KINDS = new Set(['file', 'link', 'b2', 'crm', 'orca_item', 'chat', 'node'])
/** Other people get only what the tree itself holds; the rest needs the source's own say about who may read. */
const OPEN_KINDS = new Set(['file', 'link', 'node'])
const MOST_BYTES = 50 * 1024 * 1024
const MOST_TEXT = 400_000
const READABLE =
  /^(text\/|application\/(json|xml|yaml|x-yaml))|\.(md|txt|csv|tsv|json|ya?ml|html?)$/i

export type NewAttach = {
  section: KnowledgeSection
  ref: KnowledgeItemRef
  title: string
  sub?: string | null
  at?: string | null
  sure?: number
  state?: 'linked' | 'suggested'
  hash?: string
  body?: string
}

export function toItem(core: Core, row: Row): KnowledgeItem {
  return {
    id: row.uid,
    node: core.memory.nodes.get(row.node)!.uid,
    section: row.section,
    title: row.title,
    sub: row.sub,
    at: isoOrNull(row.at),
    ref: {
      kind: row.ref_kind,
      id: row.ref_id,
      ...(row.ref_type ? { type: row.ref_type } : {}),
      ...(row.url ? { url: row.url } : {})
    },
    state: row.state,
    sure: row.sure
  }
}

export function mayRead(caller: Caller, row: Row): boolean {
  return reader(caller) === OWNER || (OPEN_KINDS.has(row.ref_kind) && row.state === 'linked')
}

/** The same thing on the same node is linked once. */
export function putAttach(
  core: Core,
  caller: Caller,
  node: number,
  input: NewAttach,
  n: number,
  at: number
): number {
  const type = input.ref.type ?? null
  const old = core.store.get(
    'select * from attach where ref_kind=? and ref_id=? and ref_type is ? and node=? and until_n is null',
    input.ref.kind,
    input.ref.id,
    type,
    node
  )
  if (old) {
    if (caller.who === WORKER) {
      renew(core, old, input, at)
    }
    return old.id
  }
  const title = core.text(input.title, 'title', 500) || 'Without a name'
  const given = Date.parse(input.at ?? '')
  const id = core.store.run(
    `insert into attach(uid, node, section, ref_kind, ref_id, ref_type, title, sub, url, hash, at, sure, state, by, from_n)
     values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    newUid('a'),
    node,
    input.section,
    input.ref.kind,
    input.ref.id,
    type,
    title,
    input.sub ? core.text(input.sub, 'sub', 500) : null,
    input.ref.url ? core.text(input.ref.url, 'url', 4000) : null,
    input.hash ?? null,
    Number.isNaN(given) ? null : given,
    Math.min(1, Math.max(0, input.sure ?? 1)),
    input.state ?? 'linked',
    caller.who,
    n
  )
  if (input.ref.kind !== 'crm') {
    const hidden = !OPEN_KINDS.has(input.ref.kind) || input.state === 'suggested'
    putDoc(core, 'file', id, node, title, input.body ?? '', hidden)
  }
  touch(core, node, at)
  return id
}

/** The thing behind a link got another name, state or day. */
export function renew(core: Core, old: Row, input: NewAttach, at: number): void {
  const title = core.text(input.title, 'title', 500) || old.title
  const sub = input.sub === undefined ? old.sub : input.sub && core.text(input.sub, 'sub', 500)
  const given = Date.parse(input.at ?? '')
  const day = Number.isNaN(given) ? old.at : given
  if (title === old.title && sub === old.sub && day === old.at) {
    return
  }
  core.store.run('update attach set title=?, sub=?, at=? where id=?', title, sub, day, old.id)
  core.store.run("update doc set title=? where kind='file' and ref=?", title, old.id)
  touch(core, old.node, at)
}

/** Only links the worker made itself; the row stays with its dates. */
export function end(core: Core, caller: Caller, params: { id?: string; key?: string }) {
  const row = params.key
    ? core.store.get(
        "select a.* from made_by_key k join attach a on a.id=k.id where k.key='attach:' || ? and a.until_n is null",
        String(params.key)
      )
    : core.store.get('select * from attach where uid=? and until_n is null', String(params.id))
  if (!row) {
    throw notFound('There is no such link.')
  }
  if (row.by !== WORKER) {
    throw forbidden('A person made this link.')
  }
  return core.change(caller, { what: 'attach.end', title: row.title }, (n, at) => {
    core.store.run('update attach set until_n=? where id=?', n, row.id)
    dropDoc(core, 'file', row.id)
    touch(core, row.node, at)
    return { change: n }
  })
}

export function add(core: Core, caller: Caller, params: NewAttach & { node: string }) {
  const node = core.node(caller, params.node, ADD)
  if (!SECTIONS.has(params.section) || !KINDS.has(params.ref?.kind)) {
    throw badRequest('Unknown section or kind of link.')
  }
  if (params.ref.kind === 'file') {
    throw badRequest('Send a file with file.put.')
  }
  if (!OPEN_KINDS.has(params.ref.kind) && reader(caller) !== OWNER) {
    throw forbidden()
  }
  if (params.ref.url !== undefined && !/^(https?:|mailto:|\/)/i.test(params.ref.url)) {
    throw badRequest('This is not a web address.')
  }
  const state = caller.who === WORKER && params.state === 'suggested' ? 'suggested' : 'linked'
  const input = { ...params, ref: { ...params.ref, id: String(params.ref.id) }, state } as NewAttach
  return core.change(caller, { what: 'attach.add', title: params.title }, (n, at) => {
    const id = putAttach(
      core,
      caller,
      node.id,
      { ...input, hash: undefined, body: undefined },
      n,
      at
    )
    return { item: itemOf(core, id), change: n }
  })
}

export const itemOf = (core: Core, id: number): KnowledgeItem =>
  toItem(core, core.store.get('select * from attach where id=?', id)!)

export function decide(core: Core, caller: Caller, params: { id: string; accept: boolean }) {
  const row = core.store.get(
    'select * from attach where uid=? and until_n is null',
    String(params.id)
  )
  if (!row || !mayRead(caller, row)) {
    throw notFound()
  }
  const node = core.node(caller, core.memory.nodes.get(row.node)!.uid, EDIT)
  return core.change(caller, { what: 'attach.decide', title: row.title }, (n, at) => {
    if (params.accept) {
      core.store.run("update attach set state='linked', sure=1 where id=?", row.id)
      core.store.run(
        "update doc set private=? where kind='file' and ref=?",
        OPEN_KINDS.has(row.ref_kind) ? 0 : 1,
        row.id
      )
    } else {
      core.store.run('update attach set until_n=? where id=?', n, row.id)
      dropDoc(core, 'file', row.id)
    }
    touch(core, node.id, at)
    return { change: n }
  })
}

type PutFile = { node: string; name?: string; type?: string; base64?: string; path?: string }

/** The file is written and named by its content first; the tree points at it only when it is there. */
export async function filePut(core: Core, caller: Caller, params: PutFile) {
  const node = core.node(caller, params.node, ADD)
  const stored = params.path
    ? await fromPath(core, caller, params.path)
    : await fromText(core, params.base64)
  const name =
    core.text(params.name ?? basename(params.path ?? ''), 'name', 300) || 'Without a name'
  const type = core.text(params.type ?? '', 'type', 200) || null
  const readable = READABLE.test(type ?? '') || READABLE.test(name)
  const body =
    readable && stored.size < 20 * 1024 * 1024
      ? core.text((await readFile(stored.path, 'utf8')).slice(0, MOST_TEXT), 'text', MOST_TEXT * 2)
      : ''
  return core.change(caller, { what: 'file.put', title: name }, (n, at) => {
    core.store.run(
      'insert or ignore into blob(hash, size, type, name) values (?,?,?,?)',
      stored.hash,
      stored.size,
      type,
      name
    )
    const id = putAttach(
      core,
      caller,
      node.id,
      {
        section: 'files',
        ref: { kind: 'file', id: stored.hash, type: type ?? undefined },
        title: name,
        sub: sizeWords(stored.size),
        at: iso(at),
        hash: stored.hash,
        body
      },
      n,
      at
    )
    return { item: itemOf(core, id), change: n }
  })
}

const sizeWords = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

const placeOf = (core: Core, hash: string): string =>
  join(core.folder, 'files', hash.slice(0, 2), hash)

type Stored = { hash: string; size: number; path: string }

async function fromText(core: Core, base64: unknown): Promise<Stored> {
  if (typeof base64 !== 'string' || base64.length > MOST_BYTES * 1.4) {
    throw badRequest('The file is missing or larger than 50 MB.')
  }
  const bytes = Buffer.from(base64, 'base64')
  const hash = createHash('sha256').update(bytes).digest('hex')
  const path = placeOf(core, hash)
  await mkdir(join(path, '..'), { recursive: true })
  await writeFile(`${path}.part`, bytes)
  await rename(`${path}.part`, path)
  return { hash, size: bytes.length, path }
}

async function fromPath(core: Core, caller: Caller, from: string): Promise<Stored> {
  core.ownerOnly(caller)
  if (!isAbsolute(from) || from.startsWith('\\\\')) {
    throw badRequest('Give the full path of a file on this PC.')
  }
  const info = await stat(from).catch(() => null)
  if (!info?.isFile()) {
    throw badRequest('There is no such file.')
  }
  const part = join(core.folder, 'files', `${newUid('p')}.part`)
  await mkdir(join(core.folder, 'files'), { recursive: true })
  await copyFile(from, part)
  const sum = createHash('sha256')
  for await (const chunk of createReadStream(part)) {
    sum.update(chunk)
  }
  const hash = sum.digest('hex')
  const path = placeOf(core, hash)
  await mkdir(join(path, '..'), { recursive: true })
  await rename(part, path)
  return { hash, size: info.size, path }
}

export async function fileRead(core: Core, caller: Caller, params: { id: string }) {
  const row = core.store.get(
    'select * from attach where uid=? and until_n is null',
    String(params.id)
  )
  if (!row || !row.hash || !mayRead(caller, row)) {
    throw notFound()
  }
  core.node(caller, core.memory.nodes.get(row.node)!.uid)
  const bytes = await readFile(placeOf(core, row.hash)).catch(() => null)
  if (!bytes || createHash('sha256').update(bytes).digest('hex') !== row.hash) {
    throw notFound('The stored file is missing or damaged.')
  }
  return {
    name: row.title,
    type: row.ref_type,
    size: bytes.length,
    base64: bytes.toString('base64')
  }
}
