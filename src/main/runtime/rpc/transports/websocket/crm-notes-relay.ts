import { readFileSync, statSync } from 'node:fs'
import { timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { chatNamesCrmUrl } from '../../../../chat-names/chat-names-crm'

/**
 * A small relay for the web app's Notes screen (the CRM's private notebook).
 *
 * Why it exists: the Notes screen speaks to the CRM through `/sam-crm/api`. Orca Dev has the CRM sign-in front there;
 * the Build web app has none. This relay answers ONLY the routes listed in `route()` below, always to the one CRM
 * address, and nothing else: it is an allow-list, not a proxy.
 *
 * What it holds: nothing. The CRM sign-in token lives only in a first-party HttpOnly, SameSite=Strict cookie of the
 * person's own browser (page scripts never see it). The server keeps no session, writes no file, and logs nothing: no
 * password, no token, no note text, no request line. Sign-in attempts are rate limited.
 *
 * Off unless configured: it answers only while `<profile>/crm-notes-relay.json` exists and says `{"enabled":true}`.
 * Deleting the file turns it off again at once (no restart); while off every route answers 404.
 */

export const NOTES_RELAY_PREFIX = '/sam-crm/api/'

const SESSION_COOKIE = 'orca_notes_session'
const CSRF_COOKIE = 'orca_notes_csrf'
const MAX_BODY_BYTES = 1024 * 1024
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const UPSTREAM_TIMEOUT_MS = 15_000
const MAX_IN_FLIGHT = 8
const MAX_SESSION_SECONDS = 7 * 24 * 60 * 60
const UNKNOWN_SESSION_SECONDS = 30 * 60
const CONFIG_CACHE_MS = 3000
const ID = /^[A-Za-z0-9_-]{1,64}$/
const TOKEN = /^[A-Za-z0-9._~+/=-]{16,8192}$/
const HEX64 = /^[a-f0-9]{64}$/

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'
type Route =
  | { kind: 'login' | 'logout' | 'csrf' | 'me' | 'list' | 'create' | 'reorder' }
  | { kind: 'update' | 'remove'; id: string }

export type CrmNotesRelayOptions = {
  /** True while the relay is switched on. Read for each request, so a switch takes effect without a restart. */
  enabled: () => boolean
  /** The CRM address; default is the one the chat names use. */
  crmOrigin?: string
  crmFetch?: typeof fetch
  now?: () => number
}

export type CrmNotesRelay = {
  handles: (url: string | undefined) => boolean
  handle: (request: IncomingMessage, response: ServerResponse) => Promise<void>
}

/** The switch: the relay is on only while this file in the profile folder says so. */
export function crmNotesRelayConfigured(userDataPath: string | undefined): () => boolean {
  if (!userDataPath) {
    return () => false
  }
  const file = join(userDataPath, 'crm-notes-relay.json')
  let checkedAt = 0
  let on = false
  return () => {
    const now = Date.now()
    if (now - checkedAt < CONFIG_CACHE_MS) {
      return on
    }
    checkedAt = now
    on = false
    try {
      if (statSync(file).size < 4096) {
        // Why a sync read of a tiny file: the answer is cached for a few seconds and only read after the path matched.
        const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
        on =
          typeof parsed === 'object' &&
          parsed !== null &&
          (parsed as { enabled?: unknown }).enabled === true
      }
    } catch {
      on = false
    }
    return on
  }
}

function route(method: string, pathname: string): Route | null {
  const path = pathname.slice(NOTES_RELAY_PREFIX.length)
  const fixed: Record<string, Partial<Record<Method, Route['kind']>>> = {
    'auth/login': { POST: 'login' },
    'auth/logout': { POST: 'logout' },
    'auth/csrf-token': { GET: 'csrf' },
    'auth/me': { GET: 'me' },
    'org/notes': { GET: 'list', POST: 'create' },
    'org/notes/reorder': { PATCH: 'reorder' }
  }
  const kind = fixed[path]?.[method as Method]
  if (kind) {
    return { kind } as Route
  }
  const match = /^org\/notes\/([^/]+)$/.exec(path)
  if (match && ID.test(match[1]) && match[1] !== 'reorder') {
    if (method === 'PATCH') {
      return { kind: 'update', id: match[1] }
    }
    if (method === 'DELETE') {
      return { kind: 'remove', id: match[1] }
    }
  }
  return null
}

function reply(
  response: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string | string[]> = {}
): void {
  if (response.headersSent || response.destroyed) {
    return
  }
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...headers
  })
  response.end(JSON.stringify(body))
}

function cookieValue(raw: string | undefined, name: string): string | null {
  if (!raw) {
    return null
  }
  const found = raw
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
  return found.length === 1 ? found[0].slice(name.length + 1) : null
}

function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown> | null> {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
    return null
  }
  const length = Number(request.headers['content-length'] ?? Number.NaN)
  if (!Number.isFinite(length) || length < 0 || length > MAX_BODY_BYTES) {
    return null
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY_BYTES) {
      return null
    }
    chunks.push(chunk as Buffer)
  }
  try {
    const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max

/** Sliding-window limiter for sign-in attempts. Counts live in memory only. */
class AttemptLimiter {
  private readonly windows = new Map<string, number[]>()
  constructor(private readonly now: () => number) {}
  /** Records one attempt; false when `key` already used `limit` attempts inside `windowMs`. */
  allow(key: string, limit: number, windowMs: number): boolean {
    const t = this.now()
    const recent = (this.windows.get(key) ?? []).filter((at) => t - at < windowMs)
    if (recent.length >= limit) {
      this.windows.set(key, recent)
      return false
    }
    recent.push(t)
    this.windows.set(key, recent)
    if (this.windows.size > 500) {
      for (const [name, times] of this.windows) {
        if (times.every((at) => t - at >= 3_600_000)) {
          this.windows.delete(name)
        }
      }
    }
    return true
  }
}

export function createCrmNotesRelay(options: CrmNotesRelayOptions): CrmNotesRelay {
  const crmFetch = options.crmFetch ?? fetch
  const now = options.now ?? Date.now
  const crmOrigin = options.crmOrigin ?? chatNamesCrmUrl()
  const limiter = new AttemptLimiter(now)
  let inFlight = 0

  const upstream = (path: string, init: RequestInit): Promise<Response> =>
    crmFetch(new URL(crmOrigin + path), {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
    })

  function cookieAttributes(request: IncomingMessage, maxAge: number): string {
    // Why Secure only behind HTTPS: the tailnet front forwards https, a test on this computer is plain http.
    const secure =
      request.headers['x-forwarded-proto'] === 'https' ||
      (request.socket as { encrypted?: boolean }).encrypted === true
    return `Path=${NOTES_RELAY_PREFIX.slice(0, -1)}; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`
  }

  function expiry(cookie: string, setCookie: string): number {
    const seconds = /(?:^|;)\s*Max-Age=(-?\d+)(?:;|$)/i.exec(setCookie)?.[1]
    const candidates = [MAX_SESSION_SECONDS]
    if (seconds !== undefined) {
      candidates.push(Number(seconds))
    }
    const parts = cookie.split('.')
    if (parts.length === 3) {
      try {
        const exp = (
          JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { exp?: unknown }
        ).exp
        if (typeof exp === 'number' && Number.isFinite(exp)) {
          candidates.push(Math.floor(exp - now() / 1000))
        }
      } catch {
        // The upstream lifetime still bounds an opaque credential.
      }
    }
    if (candidates.length === 1) {
      candidates.push(UNKNOWN_SESSION_SECONDS)
    }
    return Math.min(...candidates)
  }

  function upstreamCookie(setCookies: string[], name: string): { value: string; header: string } | null {
    for (const header of setCookies) {
      const match = new RegExp(`^${name}=([^;\\s,]{1,8192})(?:;|$)`).exec(header)
      if (match) {
        return { value: match[1], header }
      }
    }
    return null
  }

  async function signIn(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readJson(request)
    const username = body?.username
    const password = body?.password
    if (!isText(username, 256) || !username.trim() || !isText(password, 1024) || !password) {
      reply(response, 400, { error: 'bad-request' })
      return
    }
    // Why two keys: one for the whole relay (the tailnet front hides who is asking), one per account name.
    if (
      !limiter.allow('all', 20, 10 * 60_000) ||
      !limiter.allow('all-hour', 60, 60 * 60_000) ||
      !limiter.allow(`user:${username.trim().toLowerCase()}`, 5, 10 * 60_000)
    ) {
      reply(response, 429, { error: 'too-many-attempts' }, { 'Retry-After': '600' })
      return
    }
    let result: Response
    try {
      result = await upstream('/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: username.trim(), password })
      })
    } catch {
      reply(response, 503, { error: 'crm-unavailable' })
      return
    }
    void result.body?.cancel().catch(() => {})
    if (result.status === 429) {
      reply(response, 429, { error: 'crm-rate-limited' }, { 'Retry-After': '300' })
      return
    }
    if (!result.ok) {
      reply(response, result.status >= 500 ? 503 : 401, { error: 'sign-in-failed' })
      return
    }
    const token = upstreamCookie(result.headers.getSetCookie(), 'crm_token')
    if (!token || !TOKEN.test(token.value)) {
      reply(response, 503, { error: 'crm-unavailable' })
      return
    }
    const maxAge = expiry(token.value, token.header)
    if (maxAge <= 0) {
      reply(response, 503, { error: 'crm-unavailable' })
      return
    }
    reply(
      response,
      200,
      { ok: true },
      {
        'Set-Cookie': [
          `${SESSION_COOKIE}=${token.value}; ${cookieAttributes(request, maxAge)}`,
          `${CSRF_COOKIE}=; ${cookieAttributes(request, 0)}`
        ]
      }
    )
  }

  function signOut(request: IncomingMessage, response: ServerResponse): void {
    reply(
      response,
      200,
      { ok: true },
      {
        'Set-Cookie': [
          `${SESSION_COOKIE}=; ${cookieAttributes(request, 0)}`,
          `${CSRF_COOKIE}=; ${cookieAttributes(request, 0)}`
        ]
      }
    )
  }

  async function pass(
    response: ServerResponse,
    result: Response,
    shape?: (json: unknown) => unknown
  ): Promise<void> {
    const type = result.headers.get('content-type') ?? ''
    if (!/^application\/json(?:;|$)/i.test(type)) {
      void result.body?.cancel().catch(() => {})
      reply(response, result.status >= 500 ? 502 : result.ok ? 502 : result.status, {
        error: 'crm-unavailable'
      })
      return
    }
    const text = await result.text()
    if (text.length > MAX_RESPONSE_BYTES) {
      reply(response, 502, { error: 'crm-unavailable' })
      return
    }
    let json: unknown
    try {
      json = text ? JSON.parse(text) : {}
    } catch {
      reply(response, 502, { error: 'crm-unavailable' })
      return
    }
    // Only the status codes the notes screen understands; every 5xx becomes one 502.
    const status = result.status >= 500 ? 502 : result.status
    reply(response, status, result.ok && shape ? shape(json) : json)
  }

  async function handleRoute(
    found: Route,
    request: IncomingMessage,
    response: ServerResponse,
    url: URL
  ): Promise<void> {
    if (found.kind === 'login') {
      await signIn(request, response)
      return
    }
    if (found.kind === 'logout') {
      signOut(request, response)
      return
    }
    const session = cookieValue(request.headers.cookie, SESSION_COOKIE)
    if (!session || !TOKEN.test(session)) {
      reply(response, 401, { error: 'signed-out' })
      return
    }
    const write = request.method !== 'GET'
    const csrfCookie = cookieValue(request.headers.cookie, CSRF_COOKIE)
    let body: Record<string, unknown> | null = null
    let target = ''
    let method = request.method ?? 'GET'
    const headers: Record<string, string> = { Accept: 'application/json' }

    if (found.kind === 'csrf') {
      const result = await upstream('/v1/auth/csrf-token', {
        headers: { ...headers, Cookie: `crm_token=${session}` }
      })
      if (!result.ok) {
        await pass(response, result)
        return
      }
      const parsed = (await result.json().catch(() => null)) as { csrfToken?: unknown } | null
      const issued = upstreamCookie(result.headers.getSetCookie(), 'crm_csrf')
      if (
        typeof parsed?.csrfToken !== 'string' ||
        !HEX64.test(parsed.csrfToken) ||
        issued?.value !== parsed.csrfToken
      ) {
        reply(response, 503, { error: 'crm-unavailable' })
        return
      }
      reply(
        response,
        200,
        { csrfToken: parsed.csrfToken },
        { 'Set-Cookie': `${CSRF_COOKIE}=${parsed.csrfToken}; ${cookieAttributes(request, 86_400)}` }
      )
      return
    }

    if (found.kind === 'me') {
      target = '/v1/auth/me'
    } else if (found.kind === 'list') {
      // Why exact keys: only the person's own notebook (entity type "user") is ever asked for.
      const keys = [...url.searchParams.keys()].sort().join(',')
      const entity = url.searchParams.get('entity_id') ?? ''
      if (keys !== 'entity_id,entity_type' || url.searchParams.get('entity_type') !== 'user' || !ID.test(entity)) {
        reply(response, 400, { error: 'bad-request' })
        return
      }
      target = `/v1/org/notes?entity_type=user&entity_id=${encodeURIComponent(entity)}`
    } else {
      // Every write needs the double-submit token: the header must equal this browser's own cookie.
      const sent = request.headers['x-csrf-token']
      if (
        !write ||
        typeof sent !== 'string' ||
        !HEX64.test(sent) ||
        !csrfCookie ||
        !HEX64.test(csrfCookie) ||
        !sameValue(sent, csrfCookie)
      ) {
        reply(response, 403, { error: 'invalid-csrf' })
        return
      }
      headers['x-csrf-token'] = sent
      if (found.kind === 'remove') {
        target = `/v1/org/notes/${found.id}`
        method = 'DELETE'
      } else {
        body = await readJson(request)
        if (!body) {
          reply(response, 400, { error: 'bad-request' })
          return
        }
        if (found.kind === 'create') {
          if (
            !isText(body.title, 500) ||
            !isText(body.content, MAX_BODY_BYTES) ||
            body.entity_type !== 'user' ||
            typeof body.entity_id !== 'string' ||
            !ID.test(body.entity_id)
          ) {
            reply(response, 400, { error: 'bad-request' })
            return
          }
          body = {
            title: body.title,
            content: body.content,
            entity_type: 'user',
            entity_id: body.entity_id
          }
          target = '/v1/org/notes'
          method = 'POST'
        } else if (found.kind === 'update') {
          if (!isText(body.title, 500) || !isText(body.content, MAX_BODY_BYTES)) {
            reply(response, 400, { error: 'bad-request' })
            return
          }
          body = { title: body.title, content: body.content }
          target = `/v1/org/notes/${found.id}`
          method = 'PATCH'
        } else {
          const ids = body.note_ids
          if (
            !Array.isArray(ids) ||
            ids.length > 5000 ||
            !ids.every((id) => typeof id === 'string' && ID.test(id))
          ) {
            reply(response, 400, { error: 'bad-request' })
            return
          }
          body = { note_ids: ids }
          target = '/v1/org/notes/reorder'
          method = 'PATCH'
        }
        headers['Content-Type'] = 'application/json'
      }
    }

    headers.Cookie = `crm_token=${session}${write && csrfCookie ? `; crm_csrf=${csrfCookie}` : ''}`
    const result = await upstream(target, {
      method,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {})
    })
    await pass(
      response,
      result,
      // Who am I: the screen needs the user id and nothing else.
      found.kind === 'me'
        ? (json) => ({ user: { id: (json as { user?: { id?: unknown } })?.user?.id ?? null } })
        : undefined
    )
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      if (!options.enabled()) {
        reply(response, 404, { error: 'notes-off' })
        return
      }
      let url: URL
      try {
        url = new URL(request.url ?? '', 'http://relay.invalid')
      } catch {
        reply(response, 400, { error: 'bad-request' })
        return
      }
      if (/%(?:25|2f|5c|00)/i.test(url.pathname) || url.pathname.includes('\\')) {
        reply(response, 404, { error: 'not-found' })
        return
      }
      const found = route(request.method ?? '', url.pathname)
      if (!found) {
        reply(response, request.method === 'OPTIONS' ? 405 : 404, { error: 'not-found' })
        return
      }
      // Same origin only: the page that asks is served by this very server.
      const site = request.headers['sec-fetch-site']
      const origin = request.headers.origin
      if (site === 'cross-site' || site === 'same-site') {
        reply(response, 403, { error: 'cross-site' })
        return
      }
      if (request.method !== 'GET') {
        let originHost = ''
        try {
          originHost = typeof origin === 'string' ? new URL(origin).host : ''
        } catch {
          originHost = ''
        }
        if (!originHost || originHost !== request.headers.host) {
          reply(response, 403, { error: 'cross-site' })
          return
        }
      }
      if (inFlight >= MAX_IN_FLIGHT) {
        reply(response, 429, { error: 'busy' }, { 'Retry-After': '5' })
        return
      }
      inFlight += 1
      try {
        await handleRoute(found, request, response, url)
      } finally {
        inFlight -= 1
      }
    } catch {
      // Never let a relay fault reach the Orca server; the message carries no request data.
      reply(response, 502, { error: 'crm-unavailable' })
    }
  }

  return {
    handles: (url) => (url ?? '').split('?', 1)[0].startsWith(NOTES_RELAY_PREFIX),
    handle
  }
}
