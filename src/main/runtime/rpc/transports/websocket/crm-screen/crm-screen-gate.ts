// Why: the CRM screens' calls (shared with Orca Dev, config/scripts/crm-screen) ask a "gate" for the signed-in person's CRM
// session. Here that session is the one the localhost sign-in already holds (local-entry), so the screens need no second
// sign-in, and the CRM credential stays in this server's memory: no page script, cookie or response ever carries it.
import type { IncomingMessage } from 'node:http'
import { entryCookie } from '../local-entry/local-entry-http'
import type { CrmScreenSession, LocalEntry } from '../local-entry/local-entry'

const CRM_TIMEOUT_MS = 5000
const CHECK_MS = 5000

export type ScreenSession = {
  handle: string
  organizationId: string
  crmCookie: string
  crmUrl: string
  crmCsrf: string | null
  pendingCrmCsrf: Promise<string | null> | null
  active: Set<() => void>
  signOutCookie: string
}

export type ScreenGate = ReturnType<typeof createScreenGate>

type EntryPort = Pick<LocalEntry, 'crmSession' | 'crmSessionAlive' | 'endCrmSession'>

export function createScreenGate(entry: () => EntryPort | null, crmFetch: typeof fetch = fetch) {
  const sessions = new Map<string, ScreenSession>()
  const rechecks = new Map<ScreenSession, { due: number }>()
  let recheckTimer: ReturnType<typeof setTimeout> | null = null
  let checking = false

  const alive = async (session: ScreenSession): Promise<boolean> =>
    (await entry()?.crmSessionAlive(session.handle)) ?? false

  function stopTracking(session: ScreenSession): void {
    rechecks.delete(session)
    if (rechecks.size === 0 && recheckTimer) {
      clearTimeout(recheckTimer)
      recheckTimer = null
    }
  }

  function scheduleRecheck(): void {
    if (recheckTimer || checking || rechecks.size === 0) {
      return
    }
    let first = Infinity
    for (const { due } of rechecks.values()) {
      first = Math.min(first, due)
    }
    recheckTimer = setTimeout(
      () => {
        recheckTimer = null
        void revalidate()
      },
      Math.max(1, first - performance.now())
    )
    recheckTimer.unref()
  }

  async function revalidate(): Promise<void> {
    checking = true
    try {
      const now = performance.now()
      const due = [...rechecks].filter(([, check]) => check.due <= now)
      await Promise.all(
        due.map(async ([session, check]) => {
          const valid = await Promise.resolve()
            .then(() => alive(session))
            .catch(() => false)
          if (rechecks.get(session) !== check) {
            return
          }
          if (valid) {
            check.due = now + CHECK_MS
          } else {
            drop(session)
          }
        })
      )
    } finally {
      checking = false
      scheduleRecheck()
    }
  }

  function drop(session: ScreenSession): void {
    stopTracking(session)
    const closers = [...session.active]
    session.active.clear()
    sessions.delete(session.handle)
    for (const close of closers) {
      try {
        close()
      } catch {
        // A stream that is already gone is what we wanted.
      }
    }
  }

  const crmRequest = (session: ScreenSession, path: string, options: RequestInit = {}) =>
    crmFetch(new URL(session.crmUrl + path), {
      ...options,
      redirect: 'error',
      signal: options.signal ?? AbortSignal.timeout(CRM_TIMEOUT_MS)
    })

  async function requestOrg(session: ScreenSession, path: string, signal?: AbortSignal) {
    if (!(await alive(session))) {
      return new Response(null, { status: 401 })
    }
    return crmRequest(session, `/v1/org/${path}`, {
      headers: { Cookie: session.crmCookie },
      signal
    })
  }

  async function requestFrontend(session: ScreenSession, path: string, options: RequestInit = {}) {
    if (!(await alive(session))) {
      return new Response(null, { status: 401 })
    }
    const headers = new Headers(options.headers)
    headers.set(
      'Cookie',
      session.crmCookie + (session.crmCsrf ? `; crm_csrf=${session.crmCsrf}` : '')
    )
    return crmRequest(session, path, { ...options, headers })
  }

  async function frontendCsrf(session: ScreenSession): Promise<string | null> {
    if (session.crmCsrf) {
      return session.crmCsrf
    }
    session.pendingCrmCsrf ??= (async () => {
      const response = await requestFrontend(session, '/v1/auth/csrf-token')
      if (!response.ok || !(await alive(session))) {
        return null
      }
      const { csrfToken } = (await response.json()) as { csrfToken?: unknown }
      const issued = response.headers.getSetCookie()
      if (
        typeof csrfToken !== 'string' ||
        !/^[a-f0-9]{64}$/.test(csrfToken) ||
        !issued.some((header) => /^crm_csrf=([a-f0-9]{64})(?:;|$)/.exec(header)?.[1] === csrfToken)
      ) {
        return null
      }
      session.crmCsrf = csrfToken
      return csrfToken
    })().finally(() => {
      session.pendingCrmCsrf = null
    })
    return session.pendingCrmCsrf
  }

  return {
    /** The screen's own record of a sign-in; made once per sign-in and dropped when the sign-in ends. */
    sessionOf(info: CrmScreenSession, request: IncomingMessage): ScreenSession {
      let session = sessions.get(info.hash)
      if (!session) {
        session = {
          handle: info.hash,
          organizationId: info.organizationId,
          crmCookie: `crm_token=${info.token}`,
          crmUrl: info.crmUrl,
          crmCsrf: null,
          pendingCrmCsrf: null,
          active: new Set(),
          signOutCookie: entryCookie(request, '', 0)
        }
        sessions.set(info.hash, session)
      }
      return session
    },
    current: alive,
    requestOrg,
    requestFrontend,
    frontendCsrf,
    validFrontendCsrf: async (session: ScreenSession, token: unknown): Promise<boolean> =>
      (await alive(session)) && Boolean(session.crmCsrf) && token === session.crmCsrf,
    /** The CRM screens' sign-out is Orca's one sign-out. */
    async endFrontendSession(session: ScreenSession): Promise<Record<string, string>> {
      await entry()?.endCrmSession(session.handle)
      drop(session)
      return { 'Set-Cookie': session.signOutCookie }
    },
    /** `close` runs when the sign-in ends while a call or page is still in flight. */
    track(session: ScreenSession, close: () => void): () => void {
      session.active.add(close)
      if (!rechecks.has(session)) {
        rechecks.set(session, { due: performance.now() + CHECK_MS })
        scheduleRecheck()
      }
      return () => {
        session.active.delete(close)
        if (!session.active.size) {
          stopTracking(session)
        }
      }
    },
    close(): void {
      for (const session of sessions.values()) {
        drop(session)
      }
    }
  }
}
