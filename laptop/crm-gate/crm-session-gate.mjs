import { createHash, randomBytes } from 'node:crypto'
import { loginPage, noStore, sessionPage, temporarilyUnavailable } from './crm-sign-in-page.mjs'

const CRM_ORIGIN = 'https://d3blj8n8yhvyjy.cloudfront.net'
export const DEV_SESSION_COOKIE = '__Host-orca_dev_browser'
const FORM_LIMIT = 4096
const MAX_SESSION_AGE_MS = 7 * 24 * 60 * 60 * 1000
const UNKNOWN_SESSION_AGE_MS = 30 * 60 * 1000
const RETURN_AGE_MS = 5 * 60 * 1000

const randomHandle = () => randomBytes(32).toString('base64url')
function displayName(user) {
  for (const value of [user?.fullName, user?.username, user?.email]) {
    if (
      typeof value === 'string' &&
      value.trim() &&
      value.length <= 128 &&
      // oxlint-disable-next-line eslint/no-control-regex -- CRM names must not contain control bytes.
      !/[\x00-\x1f]/.test(value)
    ) {
      return value.trim()
    }
  }
  return null
}

function initials(name) {
  const words = name.split(/[\s@._-]+/).filter(Boolean)
  return (
    words.length > 1 ? words[0][0] + words[1][0] : (words[0]?.slice(0, 2) ?? '')
  ).toUpperCase()
}

function cookieValue(raw, name) {
  if (typeof raw !== 'string') {
    return null
  }
  const matches = raw
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
  if (matches.length !== 1) {
    return null
  }
  const value = matches[0].slice(name.length + 1)
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null
}

function crmCookieFrom(response, receivedAt) {
  const cookies = response.headers.getSetCookie?.() ?? [response.headers.get('set-cookie')]
  for (const header of cookies) {
    const match = /^crm_token=([^;\s,]{1,8192})(?:;|$)/.exec(header ?? '')
    if (match) {
      const seconds = /(?:^|;)\s*Max-Age=(-?\d+)(?:;|$)/i.exec(header)?.[1]
      const expires = /(?:^|;)\s*Expires=([^;]+)/i.exec(header)?.[1]
      const candidates = [receivedAt + MAX_SESSION_AGE_MS]
      if (seconds !== undefined) {
        candidates.push(receivedAt + Number(seconds) * 1000)
      } else if (expires && Number.isFinite(Date.parse(expires))) {
        candidates.push(Date.parse(expires))
      }
      const parts = match[1].split('.')
      try {
        if (parts.length === 3) {
          const exp = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).exp
          if (typeof exp === 'number' && Number.isFinite(exp)) {
            candidates.push(exp * 1000)
          }
        }
      } catch {
        // The upstream cookie lifetime still bounds an opaque credential.
      }
      if (candidates.length === 1) {
        candidates.push(receivedAt + UNKNOWN_SESSION_AGE_MS)
      }
      return { cookie: `crm_token=${match[1]}`, expiresAt: Math.min(...candidates) }
    }
  }
  return null
}

function validReturnPath(raw) {
  if (
    typeof raw !== 'string' ||
    !raw.startsWith('/') ||
    raw.startsWith('//') ||
    raw.length > 2048 ||
    // oxlint-disable-next-line eslint/no-control-regex -- Reject control bytes in a redirect target.
    /[\\\x00-\x1f]/.test(raw)
  ) {
    return '/orca'
  }
  let url
  try {
    url = new URL(raw, 'https://return.invalid')
  } catch {
    return '/orca'
  }
  if (
    url.origin !== 'https://return.invalid' ||
    url.pathname.startsWith('/orca-sign-') ||
    url.pathname === '/orca-session'
  ) {
    return '/orca'
  }
  return url.pathname + url.search
}

async function readForm(request) {
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
    return null
  }
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > FORM_LIMIT) {
      return null
    }
    chunks.push(chunk)
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
}

function answer(response, status, extra = {}) {
  response.writeHead(status, { ...noStore, 'Content-Length': '0', ...extra })
  response.end()
}

export function stripGateCookie(raw, name = DEV_SESSION_COOKIE) {
  if (typeof raw !== 'string') {
    return undefined
  }
  const result = raw
    .split(';')
    .filter((part) => part.trim().split('=', 1)[0] !== name)
    .join(';')
    .trim()
  return result || undefined
}

export function createCrmSessionGate({
  publicOrigin,
  crmFetch = fetch,
  now = Date.now,
  verifyLeaseMs = 1000,
  streamIntervalMs = 5000,
  maxSessions = 1000,
  canIssueSessions = () => true,
  loopbackChristopher = false,
  onRevoked = () => {},
  exitLink
}) {
  const origin = new URL(publicOrigin)
  const loopback = origin.protocol === 'http:' && origin.hostname === '127.0.0.1'
  if (
    origin.origin !== publicOrigin ||
    (origin.protocol !== 'https:' && !loopback) ||
    (loopbackChristopher && (!loopback || !origin.port))
  ) {
    throw new Error('Browser origin must be exact HTTPS or loopback HTTP')
  }
  const showSignIn = (response, method, status, error) =>
    loginPage(response, method, status, error, exitLink)
  const sessions = new Map()
  const returns = new Map()
  const sessionCookie = loopbackChristopher ? 'orca_christopher_session' : DEV_SESSION_COOKIE

  function cookieHeader(value, maxAgeSeconds) {
    const attributes = loopbackChristopher ? 'SameSite=Strict' : 'Secure; SameSite=Lax'
    const cookie = `${sessionCookie}=${value}; Path=/; HttpOnly; ${attributes}`
    return maxAgeSeconds === undefined ? cookie : `${cookie}; Max-Age=${maxAgeSeconds}`
  }

  const crmRequest = (path, options = {}) =>
    crmFetch(new URL(CRM_ORIGIN + path), {
      ...options,
      redirect: 'error',
      signal: options.signal ?? AbortSignal.timeout(5000)
    })

  function requestOrg(session, path, signal) {
    if (!current(session)) {
      return Promise.resolve(new Response(null, { status: 401 }))
    }
    return crmRequest(`/v1/org/${path}`, {
      headers: { Cookie: session.crmCookie },
      signal
    })
  }

  function requestFrontend(session, path, options = {}) {
    if (!current(session)) {
      return Promise.resolve(new Response(null, { status: 401 }))
    }
    const headers = new Headers(options.headers)
    headers.set(
      'Cookie',
      session.crmCookie + (session.crmCsrf ? `; crm_csrf=${session.crmCsrf}` : '')
    )
    return crmRequest(path, { ...options, headers })
  }

  async function frontendCsrf(session) {
    if (session.crmCsrf) {
      return session.crmCsrf
    }
    if (!session.pendingCrmCsrf) {
      session.pendingCrmCsrf = (async () => {
        const response = await requestFrontend(session, '/v1/auth/csrf-token')
        if (!response.ok || !current(session)) {
          return null
        }
        const { csrfToken } = await response.json()
        const cookies = response.headers.getSetCookie()
        if (
          typeof csrfToken !== 'string' ||
          !/^[a-f0-9]{64}$/.test(csrfToken) ||
          !cookies.some(
            (header) => /^crm_csrf=([a-f0-9]{64})(?:;|$)/.exec(header)?.[1] === csrfToken
          )
        ) {
          return null
        }
        session.crmCsrf = csrfToken
        return csrfToken
      })().finally(() => {
        session.pendingCrmCsrf = null
      })
    }
    return session.pendingCrmCsrf
  }

  function validFrontendCsrf(session, token) {
    return current(session) && Boolean(session.crmCsrf) && token === session.crmCsrf
  }

  function endFrontendSession(session) {
    revoke(session.handle)
    return { 'Set-Cookie': cookieHeader('', 0) }
  }

  async function probe(crmCookie, roleHint) {
    try {
      const me = await crmRequest('/v1/auth/me', { headers: { Cookie: crmCookie } })
      if (me.status === 429) {
        return { status: 429 }
      }
      if (me.status === 401 || me.status === 403) {
        return { status: me.status }
      }
      if (!me.ok) {
        return { status: 503 }
      }
      const data = await me.json()
      const userId = data?.user?.id
      const role = data?.user?.role
      const name = displayName(data?.user)
      if (typeof userId !== 'string' || !userId || userId.length > 128 || !name) {
        return { status: 503 }
      }
      if (role === 'superadmin') {
        return { status: 403 }
      }
      if (roleHint === 'superadmin') {
        return { status: 403 }
      }
      const org = await crmRequest('/v1/org/me', { headers: { Cookie: crmCookie } })
      if (org.status === 429) {
        return { status: 429 }
      }
      if (org.status === 401 || org.status === 403 || org.status === 404) {
        return { status: 403 }
      }
      if (!org.ok) {
        return { status: 503 }
      }
      const scope = await org.json()
      const organizationId = scope?.organization?.id
      if (
        typeof organizationId !== 'string' ||
        !organizationId ||
        organizationId.length > 128 ||
        scope?.userId !== userId
      ) {
        return { status: 403 }
      }
      return { status: 200, userId, role, organizationId, displayName: name }
    } catch {
      return { status: 503 }
    }
  }

  function revoke(handle) {
    const session = sessions.get(handle)
    if (!session) {
      return
    }
    sessions.delete(handle)
    session.crmCookie = ''
    disconnectStreams(session)
    onRevoked(session)
  }

  function disconnectStreams(session) {
    if (session.timer) {
      clearInterval(session.timer)
      session.timer = null
    }
    for (const close of session.active) {
      try {
        close()
      } catch {
        /* closed concurrently */
      }
    }
    session.active.clear()
  }

  function prune() {
    for (const [handle, pending] of returns) {
      if (pending.expiresAt <= now()) {
        returns.delete(handle)
      }
    }
    for (const [handle, session] of sessions) {
      if (session.expiresAt <= now()) {
        revoke(handle)
      }
    }
  }

  function current(session) {
    return Boolean(
      session &&
      sessions.get(session.handle) === session &&
      canIssueSessions() &&
      session.expiresAt > now()
    )
  }

  async function verify(session, force = false) {
    if (!canIssueSessions()) {
      revoke(session.handle)
      return { status: 503 }
    }
    if (now() >= session.expiresAt) {
      revoke(session.handle)
      return { status: 401 }
    }
    if (!force && now() - session.verifiedAt < verifyLeaseMs) {
      return { status: 200, session }
    }
    if (session.checking) {
      return session.checking
    }
    session.checking = (async () => {
      const result = await probe(
        session.crmCookie,
        session.role === 'superadmin' ? 'superadmin' : 'organization'
      )
      if (!current(session)) {
        return { status: 401 }
      }
      if (result.status === 429 || result.status === 503) {
        session.verifiedAt = -Infinity
        disconnectStreams(session)
        return { status: result.status }
      }
      if (
        result.status !== 200 ||
        result.userId !== session.userId ||
        result.organizationId !== session.organizationId ||
        result.role !== session.role
      ) {
        revoke(session.handle)
        return { status: result.status === 200 ? 403 : result.status }
      }
      session.verifiedAt = now()
      session.displayName = result.displayName
      return { status: 200, session }
    })().finally(() => {
      session.checking = null
    })
    return session.checking
  }

  async function authorize(request, force = false) {
    const handle = cookieValue(request.headers.cookie, sessionCookie)
    const session = handle ? sessions.get(handle) : null
    return session ? verify(session, force) : { status: 401 }
  }

  function track(session, close) {
    session.active.add(close)
    if (!session.timer) {
      session.timer = setInterval(() => {
        void verify(session, true)
      }, streamIntervalMs)
      session.timer.unref?.()
    }
    return () => {
      session.active.delete(close)
      if (!session.active.size && session.timer) {
        clearInterval(session.timer)
        session.timer = null
      }
    }
  }

  function deny(request, response, status = 401) {
    const navigation =
      (request.method === 'GET' || request.method === 'HEAD') &&
      (request.headers['sec-fetch-mode'] === 'navigate' ||
        request.headers.accept?.includes('text/html'))
    if (navigation && (status === 429 || status === 503)) {
      temporarilyUnavailable(response, request.method, status)
      return
    }
    if (navigation && status === 401) {
      prune()
      const old = cookieValue(request.headers.cookie, sessionCookie)
      const handle =
        old && returns.has(old) ? old : returns.size < maxSessions ? randomHandle() : null
      if (!handle) {
        response.writeHead(303, { ...noStore, Location: '/orca-sign-in' })
        response.end()
        return
      }
      returns.set(handle, { path: validReturnPath(request.url), expiresAt: now() + RETURN_AGE_MS })
      response.writeHead(303, {
        ...noStore,
        Location: '/orca-sign-in',
        'Set-Cookie': cookieHeader(handle, RETURN_AGE_MS / 1000)
      })
      response.end()
      return
    }
    answer(response, status)
  }

  async function login(request, response) {
    if (!canIssueSessions()) {
      showSignIn(response, 'GET', 503, 'CRM sign-in is preparing. Try again later.')
      return
    }
    if (request.headers.origin !== publicOrigin) {
      answer(response, 403)
      return
    }
    const fields = await readForm(request)
    if (!fields) {
      answer(response, 413)
      return
    }
    const username = fields.get('username')?.trim()
    const password = fields.get('password')
    const roleHint = 'organization'
    if (!username || username.length > 256 || !password || password.length > 1024) {
      showSignIn(response, 'GET', 400, 'Sign-in failed. Check your CRM details and try again.')
      return
    }
    const prior = cookieValue(request.headers.cookie, sessionCookie)
    if (prior) {
      revoke(prior)
    }
    let result
    try {
      result = await crmRequest('/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username, password })
      })
    } catch {
      showSignIn(response, 'GET', 503, 'CRM sign-in is unavailable. Try again later.')
      return
    }
    if (result.status === 429) {
      showSignIn(response, 'GET', 429, 'CRM is rate limiting sign-in. Wait before trying again.')
      return
    }
    if (!result.ok) {
      loginPage(
        response,
        'GET',
        result.status >= 500 ? 503 : 401,
        'Sign-in failed. Check your CRM details and try again.'
      )
      return
    }
    const upstream = crmCookieFrom(result, now())
    if (!upstream || upstream.expiresAt <= now()) {
      showSignIn(response, 'GET', 503, 'CRM sign-in is unavailable. Try again later.')
      return
    }
    const identity = await probe(upstream.cookie, roleHint)
    if (identity.status !== 200) {
      loginPage(
        response,
        'GET',
        identity.status === 429 ? 429 : identity.status === 503 ? 503 : 403,
        'CRM access could not be verified. Try again later.'
      )
      return
    }
    prune()
    if (upstream.expiresAt <= now() || (!loopbackChristopher && sessions.size >= maxSessions)) {
      showSignIn(response, 'GET', 503, 'CRM sign-in is unavailable. Try again later.')
      return
    }
    if (loopbackChristopher) {
      for (const existing of sessions.keys()) {
        revoke(existing)
      }
    }
    const handle = randomHandle()
    const pending = prior ? returns.get(prior) : null
    if (prior) {
      returns.delete(prior)
    }
    const session = {
      handle,
      crmCookie: upstream.cookie,
      userId: identity.userId,
      organizationId: identity.organizationId,
      role: identity.role,
      displayName: identity.displayName,
      epoch: randomBytes(16).toString('hex'),
      verifiedAt: now(),
      expiresAt: upstream.expiresAt,
      active: new Set(),
      timer: null,
      checking: null
    }
    sessions.set(handle, session)
    response.writeHead(303, {
      ...noStore,
      Location: pending && pending.expiresAt > now() ? pending.path : '/orca',
      'Set-Cookie': cookieHeader(
        handle,
        fields.get('remember') === '1'
          ? Math.max(0, Math.floor((session.expiresAt - now()) / 1000))
          : undefined
      )
    })
    response.end()
  }

  async function handleAuthRoute(request, response) {
    let path
    try {
      path = new URL(request.url, publicOrigin).pathname
    } catch {
      return false
    }
    if (path === '/orca-sign-in' && (request.method === 'GET' || request.method === 'HEAD')) {
      const verdict = await authorize(request, true)
      if (verdict.status === 200) {
        answer(response, 303, { Location: '/orca' })
      } else if (verdict.status === 429 || verdict.status === 503) {
        temporarilyUnavailable(response, request.method, verdict.status)
      } else {
        showSignIn(response, request.method)
      }
      return true
    }
    if (path === '/orca-sign-in' && request.method === 'POST') {
      await login(request, response)
      return true
    }
    if (path === '/orca-sign-out' && request.method === 'POST') {
      if (request.headers.origin !== publicOrigin) {
        answer(response, 403)
        return true
      }
      const handle = cookieValue(request.headers.cookie, sessionCookie)
      if (handle) {
        revoke(handle)
      }
      response.writeHead(303, {
        ...noStore,
        Location: '/orca-sign-in?signedOut=1',
        'Set-Cookie': cookieHeader('', 0),
        'Clear-Site-Data': '"cache"'
      })
      response.end()
      return true
    }
    return false
  }

  function showSession(request, response, session) {
    sessionPage(response, session, request.method)
  }
  function showProfile(request, response, session, access) {
    const body = JSON.stringify({
      displayName: session.displayName,
      initials: initials(session.displayName),
      epoch: session.epoch,
      ...(access ? { devAccess: access } : {}),
      storageScope: createHash('sha256')
        .update(JSON.stringify(['orca-browser-v1', session.userId, session.organizationId]))
        .digest('hex')
    })
    response.writeHead(200, { ...noStore, 'Content-Type': 'application/json; charset=utf-8' })
    response.end(request.method === 'HEAD' ? undefined : body)
  }
  function close() {
    for (const handle of sessions.keys()) {
      revoke(handle)
    }
    returns.clear()
  }
  function stripCookie(raw) {
    return stripGateCookie(raw, sessionCookie)
  }
  return {
    current,
    requestOrg,
    requestFrontend,
    frontendCsrf,
    validFrontendCsrf,
    endFrontendSession,
    handleAuthRoute,
    authorize,
    deny,
    track,
    showSession,
    showProfile,
    stripCookie,
    close
  }
}
