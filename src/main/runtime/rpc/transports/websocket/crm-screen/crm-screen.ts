// Why: the CRM's own screens open inside Orca on this computer's own address, for the person signed in through the localhost
// CRM entry (local-entry), with that same sign-in. The CRM screens package is not part of a release: this computer names it in
// crm-screens.json (crm-screen-settings.ts). The calls and the page server are the ones Orca Dev uses, loaded from
// config/scripts/crm-screen; what is added here is only who may enter (the entry's session) and what is said when something
// is missing. Without the switch file nothing in this folder answers.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { NOTES_RELAY_PREFIX, route as notesRoute } from '../crm-notes-relay-parts'
import type { LocalEntry } from '../local-entry/local-entry'
import { createScreenGate, type ScreenSession } from './crm-screen-gate'
import {
  NOTICE_SCRIPT,
  plainFailures,
  problemText,
  sendJson,
  sendProblemPage,
  sendScript,
  type ScreenProblem
} from './crm-screen-pages'
import {
  createRequestOriginStore,
  loadShared,
  type Handler,
  type Pages,
  type Shared
} from './crm-screen-shared'
import {
  createCrmScreenSwitchReader,
  type CrmScreenSettings,
  type CrmScreenSwitch
} from './crm-screen-settings'
import { brandText } from '../../../../../../shared/app-brand/app-brand'

const BASE = '/sam-crm'
const BIND_SCRIPT_PATH = `${BASE}/__bind.js`
const NOTICE_SCRIPT_PATH = `${BASE}/__notice.js`
const STATUS_PATH = `${BASE}/__status`
const IDLE_STOP_MS = 20 * 60_000
const IDLE_RETRY_MS = 60_000

// Used only if a request has no origin the entry accepts (the screens refuse such a request before they ask).
const NO_ORIGIN = 'https://invalid.invalid'

export type CrmScreenOptions = {
  profile: string | undefined
  entry: () => Pick<
    LocalEntry,
    'enabled' | 'crmSession' | 'crmSessionAlive' | 'endCrmSession' | 'crmOrigin'
  > | null
  crmFetch?: typeof fetch
  now?: () => number
  idleStopMs?: number
  /** Retry delay if an idle helper could not close. */
  idleCheckMs?: number
}

export function createCrmScreen(options: CrmScreenOptions) {
  const now = options.now ?? Date.now
  const readSwitch = createCrmScreenSwitchReader(options.profile, now)
  const gate = createScreenGate(options.entry, options.crmFetch)
  /** The page's own origin as the browser sees it: http on this computer itself, https on a name from the entry's list. */
  const { originOf, rememberOrigin } = createRequestOriginStore(NO_ORIGIN)
  let shared: Promise<Shared | null> | null = null
  let built: { key: string; handler: Handler; pages: Pages } | null = null
  let inFlight = 0
  let stopping = false
  let idleTimer: ReturnType<typeof setTimeout> | null = null
  let idleClosing: Promise<void> | null = null

  function sharedModules(): Promise<Shared | null> {
    shared ??= loadShared().catch((error: unknown) => {
      console.warn(
        '[crm-screen] shared modules not loaded:',
        error instanceof Error ? error.message : String(error)
      )
      shared = null
      return null
    })
    return shared
  }

  function parts(modules: Shared, settings: CrmScreenSettings): { handler: Handler; pages: Pages } {
    const key = `${settings.runtimeDir}\n${settings.packageId}`
    if (built?.key !== key) {
      void built?.pages.close().catch(() => {})
      const pages = modules.createSamCrmRuntime({
        runtimeDir: settings.runtimeDir,
        packageId: settings.packageId,
        publicOrigin: NO_ORIGIN,
        originOf,
        // The Next helper listens on a private named pipe, never on a port.
        pipe: true,
        injectHead: () =>
          `<script src="${BIND_SCRIPT_PATH}"></script><script src="${NOTICE_SCRIPT_PATH}"></script>`,
        trackResponse(
          session: ScreenSession,
          request: IncomingMessage,
          response: ServerResponse,
          upstream?: { destroy(): void }
        ) {
          const untrack = gate.track(session, () => {
            upstream?.destroy()
            request.destroy()
            response.destroy()
          })
          response.once('close', untrack)
          return untrack
        }
      })
      const handler = modules.createSamCrmApi({ gate, publicOrigin: NO_ORIGIN, originOf })
      built = { key, handler, pages }
    }
    return built
  }

  function cancelIdleStop(): void {
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  function scheduleIdleStop(delay = options.idleStopMs ?? IDLE_STOP_MS): void {
    const target = built
    if (stopping || !target || inFlight !== 0 || idleTimer || idleClosing) {
      return
    }
    idleTimer = setTimeout(() => {
      idleTimer = null
      if (stopping || built !== target || inFlight !== 0) {
        return
      }
      const closing = Promise.resolve().then(() => target.pages.close())
      idleClosing = closing
      void closing.then(
        () => {
          idleClosing = null
        },
        () => {
          idleClosing = null
          scheduleIdleStop(options.idleCheckMs ?? IDLE_RETRY_MS)
        }
      )
    }, delay)
    idleTimer.unref()
  }

  function problemOf(current: CrmScreenSwitch): ScreenProblem | null {
    if (current.state === 'bad') {
      return 'settings'
    }
    if (current.state === 'on' && !current.installed) {
      return 'not-installed'
    }
    return current.state === 'on' ? null : 'settings'
  }

  function refuse(
    request: IncomingMessage,
    response: ServerResponse,
    problem: ScreenProblem,
    api: boolean
  ): void {
    if (api) {
      sendJson(response, 503, { error: problemText(problem) })
    } else {
      sendProblemPage(request, response, problem)
    }
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const rawPath = (request.url ?? '').split('?', 1)[0]
    let url: URL
    try {
      url = new URL(request.url ?? '/', 'http://local.invalid')
    } catch {
      response.writeHead(400, { 'Cache-Control': 'no-store' }).end()
      return
    }
    const modules = await sharedModules()
    // The shell page frames these screens: the entry's blanket "never framed" is for everything else.
    response.setHeader('X-Frame-Options', 'SAMEORIGIN')
    response.setHeader('Content-Security-Policy', "frame-ancestors 'self'")
    const method = request.method ?? 'GET'
    const reading = method === 'GET' || method === 'HEAD'
    if (!modules || !modules.inSamCrm(url.pathname) || !modules.inSamCrm(rawPath)) {
      if (modules) {
        response.writeHead(404, { 'Cache-Control': 'no-store' }).end()
      } else {
        refuse(request, response, 'cannot-start', rawPath.startsWith(`${BASE}/api/`))
      }
      return
    }
    const api = modules.inSamCrmApi(url.pathname)

    // Scripts that every CRM page loads first. They hold no secret and need no sign-in.
    if (reading && url.pathname === BIND_SCRIPT_PATH) {
      sendScript(request, response, modules.BIND_SCRIPT)
      return
    }
    if (reading && url.pathname === NOTICE_SCRIPT_PATH) {
      sendScript(request, response, NOTICE_SCRIPT)
      return
    }

    // Another local port is the same site but never the same origin: only a page of this very host may use the screens.
    const site = request.headers['sec-fetch-site']
    if (
      (site === 'same-site' || site === 'cross-site') &&
      request.headers['sec-fetch-dest'] !== 'document'
    ) {
      sendJson(response, 403, { error: 'Not available to this page.' })
      return
    }

    const current = await readSwitch()
    const entry = options.entry()
    const verifiedOrigin = await entry?.crmOrigin(request)
    const info = (await entry?.crmSession(request)) ?? null
    if (!info) {
      if (api || url.pathname === STATUS_PATH) {
        sendJson(response, 401, {
          error: brandText('Sign in to Orca first.'),
          code: 'sign_in_required'
        })
      } else if (request.headers['sec-fetch-dest'] === 'document') {
        response
          .writeHead(303, {
            Location: modules.samCrmShellUrl(url),
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer'
          })
          .end()
      } else {
        sendProblemPage(request, response, 'sign-in', 401)
      }
      return
    }

    const problem = problemOf(current)
    if (url.pathname === STATUS_PATH && reading) {
      sendJson(response, 200, {
        ready: problem === null,
        ...(problem ? { message: problemText(problem) } : {})
      })
      return
    }
    // The calls change and read account data: they also need the page's own second value, which a copied cookie lacks.
    if (api && !info.bound) {
      response.writeHead(401, { 'Cache-Control': 'no-store', 'X-Orca-Bind': 'required' }).end()
      return
    }
    if (problem || current.state !== 'on') {
      refuse(request, response, problem ?? 'settings', api)
      return
    }

    if (stopping || response.destroyed) {
      return
    }
    rememberOrigin(request, verifiedOrigin)
    const { handler, pages } = parts(modules, current.settings)
    const session = gate.sessionOf(info, request)
    const id = pages.buildId()
    if (!id) {
      refuse(request, response, 'not-installed', api)
      return
    }
    if (api) {
      await handler(request, response, url, session)
      return
    }
    plainFailures(request, response)
    await pages.serve(request, response, url, session, id)
  }

  return {
    /** True for the screen's own addresses, while the switch file exists and the CRM entry is on. */
    async handles(request: IncomingMessage): Promise<boolean> {
      const path = (request.url ?? '').split('?', 1)[0]
      if (path !== BASE && !path.startsWith(`${BASE}/`)) {
        return false
      }
      if ((await readSwitch()).state === 'off' || !(await options.entry()?.enabled())) {
        return false
      }
      // The Notes relay answers some of the same /sam-crm/api/ addresses for Orca's own Notes page and the phone apps: the
      // screens take only what the CRM's own pages ask for (they name themselves as the referrer).
      if (path.startsWith(NOTES_RELAY_PREFIX)) {
        const referrer = request.headers.referer
        if (referrer) {
          return URL.canParse(referrer) && new URL(referrer).pathname.startsWith(`${BASE}/`)
        }
        return !notesRoute(request.method ?? '', path)
      }
      return true
    },

    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      inFlight += 1
      cancelIdleStop()
      response.once('close', () => {
        inFlight -= 1
        scheduleIdleStop()
      })
      try {
        await idleClosing?.catch(() => {})
        if (!stopping && !response.destroyed) {
          await answer(request, response)
        }
      } catch (error) {
        // Never let a screen fault reach Orca itself: the message names no request data.
        console.warn(
          '[crm-screen] request failed:',
          error instanceof Error ? error.message : 'error'
        )
        if (!response.headersSent) {
          const api = (request.url ?? '').startsWith(`${BASE}/api/`)
          refuse(request, response, 'cannot-start', api)
        } else {
          response.destroy()
        }
      }
    },

    /** Stops the CRM helper and ends in-flight calls. Orca's own server stop calls this. */
    async close(): Promise<void> {
      stopping = true
      cancelIdleStop()
      gate.close()
      const active = built
      built = null
      await idleClosing?.catch(() => {})
      await active?.pages.close().catch(() => {})
    }
  }
}

export type CrmScreen = ReturnType<typeof createCrmScreen>
