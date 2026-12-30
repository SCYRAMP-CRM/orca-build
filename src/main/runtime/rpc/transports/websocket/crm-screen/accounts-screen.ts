// Why: the Accounts page (/accounts in the web app) keeps the owner's records (codebases with their environment sets, email
// accounts, platform accounts, databases) in the owner's own database. It answers only the person signed in at the localhost CRM
// entry, who is the owner of this computer. The rules are in src/main/accounts-tabs; this file only says who is asking and carries
// the answers. Anyone else gets nothing, and agents, chats, the voice and the phone have no route here at all.
import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAccountsDatabases } from '../../../../../accounts-tabs/databases'
import { createAccountsEmail } from '../../../../../accounts-tabs/email'
import { createAccountsEmailWrite } from '../../../../../accounts-tabs/email-write'
import { createAccountsPlatforms } from '../../../../../accounts-tabs/platforms'
import { createAccountsPlatformWrite } from '../../../../../accounts-tabs/platform-write'
import { createAccountsImport } from '../../../../../accounts-tabs/email-import'
import { createCodebaseImport } from '../../../../../accounts-tabs/codebase-import'
import { createAccountsCodebaseWrite } from '../../../../../accounts-tabs/codebase-write'
import { createAccountsCodebases } from '../../../../../accounts-tabs/codebases'
import { createCodebaseTabs } from '../../../../../accounts-tabs/codebase-tabs'
import {
  createConnectionService,
  type Actor
} from '../../../../../accounts-tabs/connection-service'
import { createDbSource } from '../../../../../accounts-tabs/db-source'
import { createGiftStore } from '../../../../../accounts-tabs/gift-store'
import { createGiftsService, type GiftActor } from '../../../../../accounts-tabs/gifts-service'
import { createGiftsSwitch } from '../../../../../accounts-projects/gifts-switch'
import {
  createGuestSessions,
  type GuestSessions
} from '../../../../../accounts-projects/guest-sessions'
import { guestPage } from '../../../../../accounts-projects/guest-page'
import { AccountsHttpError } from '../../../../../accounts-projects/errors'
import { createLocalFiles, type LocalFiles } from '../../../../../accounts-projects/local-files'
import { secretStoreSealer } from '../../../../../accounts-projects/sealer'
import {
  buildRoutes,
  matchRoute,
  readJsonBody,
  sendError,
  sendJson,
  type RouteDeps
} from '../../../../../accounts-projects/routes'
import {
  ACCOUNTS_BASE,
  type StatusAnswer
} from '../../../../../../shared/accounts-page/accounts-connection-types'
import { sameSiteWrite } from '../local-entry/local-entry-hosts'
import type { LocalEntry } from '../local-entry/local-entry'
import { createScreenGate } from './crm-screen-gate'
import {
  GUEST_HEADER,
  createGuestLane,
  guestCookie,
  crmGetOf,
  guestToken,
  peopleOf,
  toGuestError
} from './accounts-screen-guest'

const GUEST_PAGE_PATH = '/accounts'
const GIFT_PATH = /^\/(?:guest|people|gifts|mine)(?:\/|$)/

export type AccountsScreenOptions = {
  profile: string | undefined
  entry: () =>
    | (Pick<
        LocalEntry,
        | 'enabled'
        | 'crmSession'
        | 'crmSessionAlive'
        | 'endCrmSession'
        | 'crmOrigin'
        | 'verifyOrgMember'
      > &
        Partial<Pick<LocalEntry, 'entryHosts' | 'openedAddress'>>)
    | null
  crmFetch?: typeof fetch
  /** Whether giving a setup to a person is switched on (gifts.json in the data folder). Tests pass their own. */
  giftsOn?: () => boolean | Promise<boolean>
  guests?: GuestSessions
  /** Replaced by tests. */
  files?: LocalFiles
  pcName?: () => string
}

/** Where another person can open this page: the names this server lists for itself (https), and the one this request was opened on. */
async function giftAddressOf(
  entry: ReturnType<AccountsScreenOptions['entry']>,
  request: IncomingMessage
): Promise<{ opened: string | null; known: string[] }> {
  const web = (name: string) => `https://${name}/accounts`
  const opened = (await entry?.openedAddress?.(request)) ?? null
  return {
    opened: opened ? web(opened) : null,
    known: ((await entry?.entryHosts?.()) ?? []).map(web)
  }
}

export function createAccountsScreen(options: AccountsScreenOptions) {
  const gate = createScreenGate(options.entry as never, options.crmFetch)
  const guests = options.guests ?? createGuestSessions()
  const giftsOn = options.giftsOn ?? createGiftsSwitch(options.profile)
  const lane = createGuestLane({ entry: options.entry, guests })
  const { placeOk } = lane
  let built: { deps: RouteDeps; routes: ReturnType<typeof buildRoutes>; files: LocalFiles } | null =
    null
  function parts(): NonNullable<typeof built> {
    if (!built) {
      const files =
        options.files ??
        createLocalFiles({ dataDir: options.profile ?? '', sealer: secretStoreSealer() })
      // One line per reveal or ping: who, which row, when. Never a value.
      const log = {
        warn: (message: string): void => void console.warn(`[accounts-page] ${message}`),
        info: (message: string): void => void console.info(`[accounts-page] ${message}`)
      }
      const source = createDbSource({ files, log })
      const codebases = createAccountsCodebases({ source })
      const tabs = createCodebaseTabs({ source, log, pcName: options.pcName })
      const deps: RouteDeps = {
        connection: createConnectionService({ files }),
        codebases,
        codebaseWrite: createAccountsCodebaseWrite({ source }),
        tabs,
        email: createAccountsEmail({ source }),
        emailWrite: createAccountsEmailWrite({ source, log }),
        platforms: createAccountsPlatforms({ source }),
        platformWrite: createAccountsPlatformWrite({ source, log }),
        databases: createAccountsDatabases({
          source,
          files,
          port: async () => (await files.loadConnection())?.port ?? 0
        }),
        source,
        gifts: createGiftsService({ store: createGiftStore(files), tabs, codebases }),
        emailImport: createAccountsImport({ source, log }),
        codebaseImport: createCodebaseImport({ source, log })
      }
      built = { deps, routes: buildRoutes(deps), files }
    }
    return built
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const method = request.method ?? 'GET'
    const url = new URL(request.url ?? '/', 'http://local')
    const path = url.pathname
    const site = request.headers['sec-fetch-site']
    if (site === 'same-site' || site === 'cross-site') {
      return sendError(response, new AccountsHttpError('not_allowed'))
    }
    if (method !== 'GET' && !sameSiteWrite(request.headers)) {
      return sendError(response, new AccountsHttpError('not_allowed'))
    }
    const giftsEnabled = await giftsOn()
    const info = (await options.entry()?.crmSession(request)) ?? null
    const { deps, routes, files } = parts()

    // Giving a setup to a person is off until the owner turns it on: then none of its doors exist.
    if (!giftsEnabled && GIFT_PATH.test(path.slice(ACCOUNTS_BASE.length))) {
      return sendError(response, new AccountsHttpError('not_found'))
    }
    // The gift lane's own sign-in, which needs no owner sign-in.
    if (method === 'POST' && path === `${ACCOUNTS_BASE}/guest/sign-in`) {
      if (request.headers[GUEST_HEADER] !== '1') {
        return sendError(response, new AccountsHttpError('not_allowed'))
      }
      return lane.signIn(request, response)
    }
    if (method === 'POST' && path === `${ACCOUNTS_BASE}/guest/sign-out`) {
      guests.end(guestToken(request))
      return sendJson(response, 200, { ok: true }, { 'Set-Cookie': guestCookie(request, '', 0) })
    }

    let actor: Actor = null
    let gift: GiftActor = null
    let guestEnds = 0
    if (info) {
      // Every owner call needs the page's own second value, which a copied cookie lacks.
      if (!info.bound) {
        return sendError(response, new AccountsHttpError('sign_in_required'), {
          'X-Orca-Bind': 'required'
        })
      }
      const ownerSession = gate.sessionOf(info, request)
      actor = {
        role: 'owner',
        userId: info.userId,
        displayName: info.displayName,
        crmGet: crmGetOf(gate, ownerSession)
      }
      gift = { role: 'owner', people: () => peopleOf(gate, ownerSession) }
    } else if (giftsEnabled && (await placeOk(request)) && request.headers[GUEST_HEADER] === '1') {
      const guest = guests.get(guestToken(request))
      if (guest) {
        gift = { role: 'guest', personId: guest.personId, personName: guest.personName }
        guestEnds = guest.expiresAt
      }
    }

    if (method === 'GET' && path === `${ACCOUNTS_BASE}/status`) {
      if (actor) {
        const state = await deps.connection.ownerState(actor)
        return sendJson(response, 200, {
          role: 'owner',
          ownerName: actor.displayName,
          giftsOn: giftsEnabled,
          giftAddress: await giftAddressOf(options.entry(), request),
          ...state
        } satisfies StatusAnswer)
      }
      if (gift?.role === 'guest') {
        return sendJson(response, 200, {
          role: 'guest',
          personName: gift.personName,
          expiresAt: new Date(guestEnds).toISOString()
        } satisfies StatusAnswer)
      }
      return sendJson(response, 200, {
        role: 'none',
        guestSignIn: giftsEnabled && (await placeOk(request))
      } satisfies StatusAnswer)
    }

    const found = matchRoute(routes, method, path)
    if (found === null) {
      return sendError(response, new AccountsHttpError('not_found'))
    }
    if (found === 'method') {
      response.writeHead(405, { Allow: 'GET, POST, PUT', 'Cache-Control': 'no-store' }).end()
      return
    }
    // Each route is for one kind of caller: the owner's routes refuse a person who was given a setup, and the other way round.
    const caller = found.route.who === 'owner' ? actor : gift?.role === 'guest' ? gift : null
    if (!caller) {
      return sendError(
        response,
        new AccountsHttpError(actor || gift ? 'not_allowed' : 'sign_in_required')
      )
    }
    const body = await readJsonBody(request)
    await deps.source.refreshKey()
    try {
      // The records belong to a person id: this owner's CRM account, unless the owner typed another one on the form.
      const connection = await files.loadConnection()
      const person = actor ? (connection?.personId ?? actor.userId) : ''
      const result = await found.route.run({
        actor,
        person,
        gift,
        params: found.params,
        query: url.searchParams,
        body
      })
      sendJson(response, 200, result)
    } catch (error) {
      if (found.route.who === 'guest' && error instanceof AccountsHttpError) {
        throw toGuestError(error)
      }
      throw error
    } finally {
      // The key is in memory only while a call is being answered.
      deps.source.releaseKey()
    }
  }

  function sendGuestPage(request: IncomingMessage, response: ServerResponse): void {
    const nonce = randomBytes(16).toString('base64')
    const html = guestPage(nonce)
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': Buffer.byteLength(html),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; font-src 'self'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
    })
    response.end(request.method === 'HEAD' ? undefined : html)
  }

  return {
    async handles(request: IncomingMessage): Promise<boolean> {
      const path = (request.url ?? '').split('?', 1)[0]
      if (!options.profile || (await options.entry()?.enabled()) !== true) {
        return false
      }
      if (path === ACCOUNTS_BASE || path.startsWith(`${ACCOUNTS_BASE}/`)) {
        return true
      }
      // /accounts for anyone who is not the owner signed in: the gift page. The owner gets the web app.
      return (
        path === GUEST_PAGE_PATH &&
        (request.method === 'GET' || request.method === 'HEAD') &&
        (await placeOk(request)) &&
        !(await options.entry()?.crmSession(request)) &&
        (request.headers['sec-fetch-dest'] ?? 'document') === 'document' &&
        (await giftsOn())
      )
    },
    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      try {
        if ((request.url ?? '').split('?', 1)[0] === GUEST_PAGE_PATH) {
          return sendGuestPage(request, response)
        }
        await answer(request, response)
      } catch (error) {
        if (error instanceof AccountsHttpError) {
          if (!response.headersSent) {
            sendError(response, error)
          }
          return
        }
        // Nothing of the error is logged: it could carry a value.
        console.warn('[accounts-page] request failed')
        if (!response.headersSent) {
          sendError(response, new AccountsHttpError('unavailable'))
        } else {
          response.destroy()
        }
      }
    },
    close(): void {
      built = null
      gate.close()
      guests.endAll()
    }
  }
}

export type AccountsScreen = ReturnType<typeof createAccountsScreen>
