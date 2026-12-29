import { EDIT, VIEW, type Caller, type Core } from './core.ts'
import { badRequest, notFound } from './fault.ts'
import { touch } from './facts.ts'
import { newUid } from './store.ts'

type LinkParams = { a: string; b: string; kind: string; label?: string }

export function add(core: Core, caller: Caller, params: LinkParams) {
  const a = core.node(caller, params.a, EDIT)
  const b = core.node(caller, params.b, VIEW)
  if ((params.kind !== 'related' && params.kind !== 'next') || a.id === b.id) {
    throw badRequest('Choose two nodes and "related" or "next".')
  }
  return core.change(caller, { what: 'link.add' }, (n, at) => {
    if (!find(core, a.id, b.id, params.kind)) {
      core.store.run(
        'insert into edge(uid, a, b, kind, label, from_n) values (?,?,?,?,?,?)',
        newUid('e'),
        a.id,
        b.id,
        params.kind,
        params.label ? core.text(params.label, 'label', 200) : null,
        n
      )
      touch(core, a.id, at)
      touch(core, b.id, at)
    }
    return { change: n }
  })
}

function find(core: Core, a: number, b: number, kind: string) {
  const both = kind === 'related' ? 'or (a=?2 and b=?1)' : ''
  return core.store.get(
    `select id from edge where ((a=?1 and b=?2) ${both}) and kind=?3 and until_n is null`,
    a,
    b,
    kind
  )
}

export function remove(core: Core, caller: Caller, params: LinkParams) {
  const a = core.node(caller, params.a, EDIT)
  const b = core.node(caller, params.b, VIEW)
  const row = find(core, a.id, b.id, params.kind)
  if (!row) {
    throw notFound()
  }
  return core.change(caller, { what: 'link.remove' }, (n, at) => {
    core.store.run('update edge set until_n=? where id=?', n, row.id)
    touch(core, a.id, at)
    touch(core, b.id, at)
    return { change: n }
  })
}
