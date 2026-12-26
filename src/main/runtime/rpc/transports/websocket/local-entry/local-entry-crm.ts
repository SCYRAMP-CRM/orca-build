// Why: the server asks the CRM itself who a sign-in is; nothing the browser says counts. Uses only the CRM routes live today.
export type CrmIdentity = { userId: string; organizationId: string; displayName: string }

export type CrmLogin =
  | { status: 'ok'; cookie: string; expiresAt: number; identity: CrmIdentity }
  | { status: 'invalid' | 'forbidden' | 'rate-limited' | 'unavailable' }

export type CrmCheck =
  | { status: 'ok'; identity: CrmIdentity }
  | { status: 'rejected' | 'unavailable' }

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const TIMEOUT_MS = 10_000

export type CrmClient = {
  login(username: string, password: string): Promise<CrmLogin>
  verify(cookie: string): Promise<CrmCheck>
}

function displayNameOf(user: unknown): string | null {
  if (!user || typeof user !== 'object') {
    return null
  }
  const record = user as Record<string, unknown>
  for (const key of ['fullName', 'full_name', 'name', 'username', 'email']) {
    const value = record[key]
    if (typeof value === 'string' && value.trim() && value.length <= 200) {
      return value.trim()
    }
  }
  return null
}

function sessionExpiry(
  setCookie: string[],
  now: number
): { cookie: string; expiresAt: number } | null {
  for (const header of setCookie) {
    const match = /^crm_token=([^;\s,]{1,8192})(?:;|$)/.exec(header)
    if (!match) {
      continue
    }
    const candidates = [now + MAX_AGE_MS]
    const maxAge = /(?:^|;)\s*Max-Age=(-?\d+)/i.exec(header)?.[1]
    if (maxAge !== undefined) {
      candidates.push(now + Number(maxAge) * 1000)
    }
    const parts = match[1].split('.')
    if (parts.length === 3) {
      try {
        const exp: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')).exp
        if (typeof exp === 'number' && Number.isFinite(exp)) {
          candidates.push(exp * 1000)
        }
      } catch {
        // An opaque credential is still bounded by the cookie lifetime and the seven-day cap.
      }
    }
    return { cookie: `crm_token=${match[1]}`, expiresAt: Math.min(...candidates) }
  }
  return null
}

export function createCrmClient(baseUrl: string, fetchImpl: typeof fetch = fetch): CrmClient {
  const base = baseUrl.replace(/\/+$/, '')
  const request = (path: string, init: RequestInit): Promise<Response> =>
    fetchImpl(`${base}${path}`, {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })

  async function identityFor(cookie: string): Promise<CrmCheck> {
    try {
      const me = await request('/v1/auth/me', { headers: { Cookie: cookie } })
      if (me.status === 401 || me.status === 403) {
        return { status: 'rejected' }
      }
      if (!me.ok) {
        return { status: 'unavailable' }
      }
      const user = ((await me.json()) as { user?: Record<string, unknown> } | null)?.user
      const userId = user?.id
      const displayName = displayNameOf(user)
      if (typeof userId !== 'string' || !userId || userId.length > 128 || !displayName) {
        return { status: 'unavailable' }
      }
      // A platform administrator is not a member of an organisation and never owns a computer here.
      if (user?.role === 'superadmin') {
        return { status: 'rejected' }
      }
      const org = await request('/v1/org/me', { headers: { Cookie: cookie } })
      if (org.status === 401 || org.status === 403 || org.status === 404) {
        return { status: 'rejected' }
      }
      if (!org.ok) {
        return { status: 'unavailable' }
      }
      const scope = (await org.json()) as {
        organization?: { id?: unknown }
        userId?: unknown
      } | null
      const organizationId = scope?.organization?.id
      if (
        typeof organizationId !== 'string' ||
        !organizationId ||
        organizationId.length > 128 ||
        scope?.userId !== userId
      ) {
        return { status: 'rejected' }
      }
      return { status: 'ok', identity: { userId, organizationId, displayName } }
    } catch {
      return { status: 'unavailable' }
    }
  }

  return {
    async login(username, password) {
      let response: Response
      try {
        response = await request('/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ username, password })
        })
      } catch {
        return { status: 'unavailable' }
      }
      if (response.status === 429) {
        return { status: 'rate-limited' }
      }
      if (response.status === 403) {
        return { status: 'forbidden' }
      }
      if (response.status >= 500) {
        return { status: 'unavailable' }
      }
      if (!response.ok) {
        return { status: 'invalid' }
      }
      const upstream = sessionExpiry(response.headers.getSetCookie?.() ?? [], Date.now())
      if (!upstream || upstream.expiresAt <= Date.now()) {
        return { status: 'unavailable' }
      }
      const checked = await identityFor(upstream.cookie)
      if (checked.status === 'ok') {
        return { status: 'ok', ...upstream, identity: checked.identity }
      }
      return { status: checked.status === 'rejected' ? 'forbidden' : 'unavailable' }
    },
    verify: identityFor
  }
}
