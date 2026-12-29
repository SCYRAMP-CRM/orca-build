// Why: the Accounts page (/accounts in the web app) keeps the owner's records (codebases with their environment sets, email
// accounts, platform accounts, databases) in the owner's own database. It answers only the person signed in at the localhost CRM
// entry, who is the owner of this computer. The rules are in src/main/accounts-tabs; this file only says who is asking and carries
// the answers. Anyone else gets nothing, and agents, chats, the voice and the phone have no route here at all.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createAccountsDatabases } from '../../../../../accounts-tabs/databases'
import { createAccountsEmail } from '../../../../../accounts-tabs/email'
import { createAccountsEmailWrite } from '../../../../../accounts-tabs/email-write'
import { createAccountsPlatforms } from '../../../../../accounts-tabs/platforms'
import { createAccountsPlatformWrite } from '../../../../../accounts-tabs/platform-write'
import { createAccountsCodebaseWrite } from '../../../../../accounts-tabs/codebase-write'
import { createAccountsCodebases } from '../../../../../accounts-tabs/codebases'
import { createCodebaseTabs } from '../../../../../accounts-tabs/codebase-tabs'
import {
  createConnectionService,
  type Actor
} from '../../../../../accounts-tabs/connection-service'
import { createDbSource } from '../../../../../accounts-tabs/db-source'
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

export type AccountsScreenOptions = {
  profile: string | undefined
  entry: () => Pick<LocalEntry, 'enabled' | 'crmSession'> | null
  /** Replaced by tests. */
  files?: LocalFiles
  pcName?: () => string
}

export function createAccountsScreen(options: AccountsScreenOptions) {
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
      const deps: RouteDeps = {
        connection: createConnectionService({ files }),
        codebases: createAccountsCodebases({ source }),
        codebaseWrite: createAccountsCodebaseWrite({ source }),
        tabs: createCodebaseTabs({ source, log, pcName: options.pcName }),
        email: createAccountsEmail({ source }),
        emailWrite: createAccountsEmailWrite({ source, log }),
        platforms: createAccountsPlatforms({ source }),
        platformWrite: createAccountsPlatformWrite({ source, log }),
        databases: createAccountsDatabases({
          source,
          port: async () => (await files.loadConnection())?.port ?? 0
        }),
        source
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
    const info = options.entry()?.crmSession(request) ?? null
    let actor: Actor = null
    if (info) {
      // Every call needs the page's own second value, which a copied cookie lacks.
      if (!info.bound) {
        return sendError(response, new AccountsHttpError('sign_in_required'), {
          'X-Orca-Bind': 'required'
        })
      }
      actor = { role: 'owner', userId: info.userId, displayName: info.displayName }
    }
    const { deps, routes, files } = parts()

    if (method === 'GET' && path === `${ACCOUNTS_BASE}/status`) {
      if (!actor) {
        return sendJson(response, 200, { role: 'none', guestSignIn: false } satisfies StatusAnswer)
      }
      const state = await deps.connection.ownerState(actor)
      return sendJson(response, 200, {
        role: 'owner',
        ownerName: actor.displayName,
        giftsOn: false,
        ...state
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
    if (!actor) {
      return sendError(response, new AccountsHttpError('sign_in_required'))
    }
    const body = await readJsonBody(request)
    await deps.source.refreshKey()
    try {
      // The records belong to a person id: this owner's CRM account, unless the owner typed another one on the form.
      const person = (await files.loadConnection())?.personId ?? actor.userId
      const result = await found.route.run({
        actor,
        person,
        params: found.params,
        query: url.searchParams,
        body
      })
      sendJson(response, 200, result)
    } finally {
      // The key is in memory only while a call is being answered.
      deps.source.releaseKey()
    }
  }

  return {
    handles(request: IncomingMessage): boolean {
      const path = (request.url ?? '').split('?', 1)[0]
      return (
        (path === ACCOUNTS_BASE || path.startsWith(`${ACCOUNTS_BASE}/`)) &&
        options.entry()?.enabled() === true &&
        Boolean(options.profile)
      )
    },
    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      try {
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
    }
  }
}

export type AccountsScreen = ReturnType<typeof createAccountsScreen>
