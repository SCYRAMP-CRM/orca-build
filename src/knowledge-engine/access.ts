import { card } from './cards.ts'
import { ADD, EDIT, VIEW, type Caller, type Core } from './core.ts'
import { badRequest } from './fault.ts'
import { OWNER } from './memory.ts'

const RIGHTS: Record<string, number> = { view: VIEW, add: ADD, edit: EDIT }
const PERSON = /^crm:[A-Za-z0-9_-]{1,80}$/

export function list(core: Core, caller: Caller, params: { node?: string }) {
  core.ownerOnly(caller)
  const only = params.node ? core.node(caller, params.node).id : null
  return {
    grants: core.memory.grants
      .filter((grant) => only === null || grant.node === only)
      .map((grant) => ({
        who: grant.who,
        node: {
          id: core.memory.nodes.get(grant.node)!.uid,
          name: core.memory.nodes.get(grant.node)!.name
        },
        right: card(core, { who: grant.who, how: 'screen' }, core.view(caller), grant.node).right
      }))
  }
}

export function grant(
  core: Core,
  caller: Caller,
  params: { who: string; node: string; right: string }
) {
  core.ownerOnly(caller)
  const node = core.node(caller, params.node)
  const right = RIGHTS[params.right]
  if (!right || params.who === OWNER || !PERSON.test(params.who)) {
    throw badRequest('Choose a person of the CRM and view, add or edit.')
  }
  return core.change(caller, { what: 'access.grant', title: node.name }, (n) => {
    close(core, params.who, node.id, n)
    core.store.run(
      'insert into access(who, node, right, from_n) values (?,?,?,?)',
      params.who,
      node.id,
      right,
      n
    )
    core.memory.grants.push({ who: params.who, node: node.id, right })
    core.memory.shape++
    core.note(node.id, 0)
    return { change: n }
  })
}

export function revoke(core: Core, caller: Caller, params: { who: string; node: string }) {
  core.ownerOnly(caller)
  const node = core.node(caller, params.node)
  return core.change(caller, { what: 'access.revoke', title: node.name }, (n) => {
    close(core, params.who, node.id, n)
    core.memory.shape++
    core.note(node.id, 0)
    return { change: n }
  })
}

function close(core: Core, who: string, node: number, n: number): void {
  core.store.run(
    'update access set until_n=? where who=? and node=? and until_n is null',
    n,
    who,
    node
  )
  core.memory.grants = core.memory.grants.filter((one) => one.who !== who || one.node !== node)
}
