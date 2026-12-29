// The routes under /orca-accounts. Plain HTTP (not RPC), so no agent, chat, voice or phone call can reach a value: they have no
// CRM sign-in cookie and no page bind value. The owner is the person signed in at the computer's own CRM entry; everyone else
// gets nothing. Paths and answers are the records page's own, with this prefix instead of /accounts.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { AccountsError } from '../../shared/accounts-page/accounts-connection-types'
import { ACCOUNTS_BASE } from '../../shared/accounts-page/accounts-connection-types'
import type { ConnectionService } from '../accounts-tabs/connection-service'
import type { Actor } from '../accounts-tabs/connection-service'
import type { AccountsCodebases } from '../accounts-tabs/codebases'
import type { AccountsCodebaseWrite } from '../accounts-tabs/codebase-write'
import type { CodebaseTabs } from '../accounts-tabs/codebase-tabs'
import type { AccountsEmail } from '../accounts-tabs/email'
import type { AccountsEmailWrite } from '../accounts-tabs/email-write'
import type { AccountsPlatforms } from '../accounts-tabs/platforms'
import type { AccountsPlatformWrite } from '../accounts-tabs/platform-write'
import type { AccountsDatabases } from '../accounts-tabs/databases'
import type { DbSource } from '../accounts-tabs/db-source'
import type { AccountsImport } from '../accounts-tabs/email-import'
import type { CodebaseImport } from '../accounts-tabs/codebase-import'
import type { GiftActor, GiftsService } from '../accounts-tabs/gifts-service'
import { AccountsHttpError } from './errors'

const BODY_LIMIT = 400_000
const BODY_TIMEOUT_MS = 8000
const MAX_READING = 16

export type RouteArgs = {
  actor: Actor
  /** The person id the records are asked for (the owner's CRM account, unless one was typed on the form). */
  person: string
  /** Who asks, as the gifts' rules see them: the owner (with the list of people) or a person who was given a setup. */
  gift: GiftActor
  params: string[]
  query: URLSearchParams
  body: unknown
}
type Handler = (args: RouteArgs) => Promise<unknown> | unknown
/** `who` says which kind of caller the route is for: the owner's routes refuse a gifted person, and the other way round. */
export type Route = {
  method: 'GET' | 'POST' | 'PUT'
  pattern: RegExp
  run: Handler
  who: 'owner' | 'guest'
}

export type RouteDeps = {
  connection: ConnectionService
  codebases: AccountsCodebases
  codebaseWrite: AccountsCodebaseWrite
  tabs: CodebaseTabs
  email: AccountsEmail
  emailWrite: AccountsEmailWrite
  platforms: AccountsPlatforms
  platformWrite: AccountsPlatformWrite
  databases: AccountsDatabases
  source: DbSource
  gifts: GiftsService
  emailImport: AccountsImport
  codebaseImport: CodebaseImport
}

const re = (path: string): RegExp => new RegExp(`^${path}$`)
const ID = '([^/]+)'
const crmOf = (actor: Actor): ((path: string) => Promise<unknown>) => {
  if (actor?.crmGet) {
    return actor.crmGet
  }
  throw new AccountsHttpError('unavailable', 'The CRM cannot be read from here right now.')
}
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function buildRoutes(deps: RouteDeps): Route[] {
  const {
    connection: c,
    codebases,
    codebaseWrite,
    tabs,
    email,
    emailWrite,
    platforms,
    platformWrite,
    databases,
    gifts,
    emailImport,
    codebaseImport
  } = deps
  const r = (method: Route['method'], path: string, run: Handler): Route => ({
    method,
    pattern: re(path),
    run,
    who: 'owner'
  })
  const g = (method: Route['method'], path: string, run: Handler): Route => ({
    method,
    pattern: re(path),
    run,
    who: 'guest'
  })
  return [
    r('GET', '/connection', ({ actor }) => c.connectionSummary(actor)),
    r('POST', '/connection/test', ({ actor, body }) => c.testConnection(actor, body)),
    r('POST', '/connection', ({ actor, body }) => c.saveConnection(actor, body)),
    r('POST', '/connection/ping', ({ actor }) => c.ping(actor)),
    r('POST', '/connection/forget', ({ actor }) => c.forgetConnection(actor)),
    r('POST', '/key/load', ({ actor, body }) => c.loadKey(actor, body)),
    r('POST', '/key/backup', ({ actor, body }) => c.keyBackup(actor, body)),

    // Copying from the CRM: reads it with the owner's own CRM sign-in and only adds what is missing. {apply: true} copies; anything else checks.
    r('POST', '/codebases/import', ({ actor, person, body }) =>
      codebaseImport.run({
        person,
        apply: isObject(body) && body.apply === true,
        crm: crmOf(actor)
      })
    ),
    r('POST', '/email/import', ({ actor, person, body }) =>
      emailImport.run({ person, apply: isObject(body) && body.apply === true, crm: crmOf(actor) })
    ),

    r('GET', '/codebases', ({ person }) => codebases.list(person)),
    r('POST', '/codebases', ({ person, body }) => codebaseWrite.create(person, body)),
    r('PUT', `/codebases/${ID}`, ({ person, params, body }) =>
      codebaseWrite.update(person, params[0], body)
    ),
    r('GET', `/codebases/${ID}/tabs`, ({ person, params, query }) =>
      tabs.read(person, params[0], { disabled: query.get('disabled') === '1' })
    ),
    r('PUT', `/codebases/${ID}/sections/${ID}`, ({ person, params, body }) =>
      tabs.setSection(person, params[0], params[1], isObject(body) ? body.description : undefined)
    ),
    r('POST', `/codebases/${ID}/links`, ({ person, params, body }) =>
      tabs.addLink(person, params[0], body)
    ),
    r('PUT', `/links/${ID}`, ({ person, params, body }) =>
      tabs.updateLink(person, params[0], body)
    ),
    r('POST', `/links/${ID}/disable`, ({ person, params }) => tabs.disableLink(person, params[0])),
    r('POST', `/links/${ID}/enable`, ({ person, params }) => tabs.enableLink(person, params[0])),
    r('POST', `/codebases/${ID}/subsets`, ({ person, params, body }) =>
      tabs.addSubset(person, params[0], isObject(body) ? body.name : undefined)
    ),
    r('PUT', `/subsets/${ID}`, ({ person, params, body }) =>
      tabs.renameSubset(person, params[0], isObject(body) ? body.name : undefined)
    ),
    r('POST', `/subsets/${ID}/disable`, ({ person, params }) =>
      tabs.disableSubset(person, params[0])
    ),
    r('POST', `/subsets/${ID}/enable`, ({ person, params }) =>
      tabs.enableSubset(person, params[0])
    ),
    r('POST', `/subsets/${ID}/vars`, ({ person, params, body }) =>
      tabs.addVar(person, params[0], body)
    ),
    r('PUT', `/vars/${ID}`, ({ person, params, body }) => tabs.updateVar(person, params[0], body)),
    r('POST', `/vars/${ID}/disable`, ({ person, params }) => tabs.disableVar(person, params[0])),
    r('POST', `/vars/${ID}/enable`, ({ person, params }) => tabs.enableVar(person, params[0])),
    r('POST', `/vars/${ID}/reveal`, ({ person, params }) => tabs.reveal(person, params[0])),
    r('POST', `/subsets/${ID}/reveal`, ({ person, params }) => tabs.revealSet(person, params[0])),
    r('GET', '/email', ({ person, query }) =>
      email.list(person, { disabled: query.get('disabled') === '1' })
    ),
    r('POST', '/email', ({ person, body }) => emailWrite.create(person, body)),
    r('PUT', `/email/${ID}`, ({ person, params, body }) =>
      emailWrite.update(person, params[0], body)
    ),
    r('POST', `/email/${ID}/disable`, ({ person, params }) =>
      emailWrite.disable(person, params[0])
    ),
    r('POST', `/email/${ID}/enable`, ({ person, params }) => emailWrite.enable(person, params[0])),
    r('POST', `/email/${ID}/reveal`, ({ person, params }) => emailWrite.reveal(person, params[0])),

    r('GET', '/platforms', ({ person, query }) =>
      platforms.list(person, { disabled: query.get('disabled') === '1' })
    ),
    r('POST', '/platforms', ({ person, body }) => platformWrite.create(person, body)),
    r('PUT', `/platforms/${ID}`, ({ person, params, body }) =>
      platformWrite.update(person, params[0], body)
    ),
    r('POST', `/platforms/${ID}/disable`, ({ person, params }) =>
      platformWrite.disable(person, params[0])
    ),
    r('POST', `/platforms/${ID}/enable`, ({ person, params }) =>
      platformWrite.enable(person, params[0])
    ),
    r('POST', `/platforms/${ID}/password/reveal`, ({ person, params }) =>
      platformWrite.reveal(person, params[0])
    ),
    r('POST', `/platforms/${ID}/password/disable`, ({ person, params }) =>
      platformWrite.passwordDisable(person, params[0])
    ),
    r('POST', `/platforms/${ID}/password/enable`, ({ person, params }) =>
      platformWrite.passwordEnable(person, params[0])
    ),

    r('GET', '/databases', () => databases.list()),
    r('PUT', '/databases/second', ({ body }) => databases.saveSecond(body)),
    r('POST', '/databases/second/forget', () => databases.forgetSecond()),
    r('POST', `/databases/${ID}/ping`, ({ person, params }) => databases.ping(person, params[0])),

    r('GET', '/people', async ({ gift }) => ({ people: await gifts.people(gift) })),
    r('GET', '/gifts', async ({ gift }) => ({ gifts: await gifts.list(gift) })),
    r('POST', '/gifts', ({ gift, person, body }) => gifts.give(gift, person, body)),
    r('POST', `/gifts/${ID}/take-back`, ({ gift, params }) => gifts.takeBack(gift, params[0])),
    g('GET', '/mine', async ({ gift }) => ({ gifts: await gifts.mineList(gift) })),
    g('POST', `/mine/${ID}/open`, ({ gift, params }) => gifts.mineOpen(gift, params[0])),
    g('POST', `/mine/${ID}/reveal`, ({ gift, params, body }) =>
      gifts.mineReveal(gift, params[0], body)
    ),

    r('POST', `/codebases/${ID}/env`, ({ person, params, body }) =>
      tabs.addEnv(person, params[0], body)
    )
  ]
}

export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string | string[]> = {}
): void {
  const text = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  })
  response.end(text)
}

export function sendError(
  response: ServerResponse,
  error: AccountsHttpError,
  headers: Record<string, string> = {}
): void {
  const body: AccountsError = {
    error: error.message,
    code: error.code,
    message: error.message,
    ...(error.field ? { field: error.field } : {})
  }
  sendJson(response, error.status, body, headers)
}

let reading = 0

/** The JSON body of a write, read with a size, time and count limit. Null: not JSON or too large. */
export async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  if (request.method === 'GET') {
    return undefined
  }
  const json = /^application\/json\s*(?:;|$)/i.test(request.headers['content-type'] ?? '')
  if (reading >= MAX_READING) {
    throw new AccountsHttpError('rate_limited')
  }
  reading += 1
  const timer = setTimeout(() => request.destroy(), BODY_TIMEOUT_MS)
  try {
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of request) {
      size += (chunk as Buffer).length
      if (size > BODY_LIMIT) {
        throw new AccountsHttpError('invalid', 'That is too large.')
      }
      chunks.push(chunk as Buffer)
    }
    const text = Buffer.concat(chunks).toString('utf8')
    if (text === '') {
      return {}
    }
    if (!json) {
      throw new AccountsHttpError('invalid', 'Send JSON.')
    }
    return JSON.parse(text) as unknown
  } catch (error) {
    throw error instanceof AccountsHttpError
      ? error
      : new AccountsHttpError('invalid', 'That is not valid JSON.')
  } finally {
    clearTimeout(timer)
    reading -= 1
  }
}

/** Finds the route for a method and a path under the base, with its captured ids. */
export function matchRoute(routes: Route[], method: string, path: string) {
  const rest = path.slice(ACCOUNTS_BASE.length) || '/'
  for (const route of routes) {
    const hit = route.pattern.exec(rest)
    if (hit && route.method === method) {
      return { route, params: hit.slice(1) }
    }
  }
  const known = routes.some((route) => route.pattern.test(rest))
  return known ? ('method' as const) : null
}
