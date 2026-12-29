import type { Core } from './core.ts'

export type DocKind = 'node' | 'fact' | 'file' | 'record'

/** Everything that can be found has one row in `doc`; its old vector goes with its old text. */
export function putDoc(
  core: Core,
  kind: DocKind,
  ref: number,
  node: number | null,
  title: string,
  body: string,
  hidden = false
): void {
  if (kind === 'node' || kind === 'file') {
    core.spelling.learn(title)
  }
  const old = core.store.get(
    'select id, title, body, node from doc where kind=? and ref=?',
    kind,
    ref
  )
  if (!old) {
    const id = core.store.run(
      'insert into doc(kind, ref, node, private, title, body) values (?,?,?,?,?,?)',
      kind,
      ref,
      node,
      hidden ? 1 : 0,
      title,
      body
    )
    core.store.run('insert or ignore into vector_todo(doc) values (?)', id)
    return
  }
  if (old.title === title && old.body === body) {
    if (old.node !== node) {
      core.store.run('update doc set node=? where id=?', node, old.id)
    }
    return
  }
  core.store.run('update doc set node=?, title=?, body=? where id=?', node, title, body, old.id)
  core.store.run('delete from vector where doc=?', old.id)
  core.store.run('insert or ignore into vector_todo(doc) values (?)', old.id)
  core.later(() => core.vectors.delete(old.id))
}

export function dropDoc(core: Core, kind: DocKind, ref: number): void {
  const old = core.store.get('select id from doc where kind=? and ref=?', kind, ref)
  if (old) {
    core.store.run('delete from doc where id=?', old.id)
    core.store.run('delete from vector where doc=?', old.id)
    core.later(() => core.vectors.delete(old.id))
  }
}

export function putNodeDoc(core: Core, id: number): void {
  const node = core.store.get('select name, note, state from node where id=?', id)
  if (!node || node.state !== 'live') {
    dropDoc(core, 'node', id)
    return
  }
  const others = core.store.all('select name from other_name where node=?', id).map((r) => r.name)
  putDoc(core, 'node', id, id, [node.name, ...others].join(' / '), node.note)
}
