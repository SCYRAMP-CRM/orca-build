// Why: the entry's plain HTTP parts (settings file, cookie, JSON in and out) stay apart from its decisions.
import { existsSync, readFileSync } from 'node:fs'
import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { isLoopbackHostHeader, parseHostHeader, type HostPolicy } from './local-entry-hosts'

export const LOCAL_ENTRY_SWITCH_FILE = 'crm-entry.json'
export const BIND_HEADER = 'x-orca-entry-bind'
const BODY_LIMIT = 4096

const CLAIM_ORGANIZATION_ID = /^\S{1,128}$/
const MAX_CLAIM_ORGANIZATIONS = 20

/**
 * The organisations whose CRM accounts may claim this computer when it has no owner (`claimOrganizations` in the
 * settings file). Missing, empty, not a list, a bad entry or too many entries all mean nobody can claim: a damaged
 * setting never opens the computer.
 */
export function parseClaimOrganizations(raw: unknown): {
  state: 'off' | 'set' | 'damaged'
  ids: readonly string[]
} {
  if (raw === undefined || raw === null) {
    return { state: 'off', ids: [] }
  }
  if (
    !Array.isArray(raw) ||
    raw.length > MAX_CLAIM_ORGANIZATIONS ||
    raw.some((id) => typeof id !== 'string' || !CLAIM_ORGANIZATION_ID.test(id))
  ) {
    return { state: 'damaged', ids: [] }
  }
  return raw.length === 0 ? { state: 'off', ids: [] } : { state: 'set', ids: raw as string[] }
}

export type LocalEntryConfig = HostPolicy & {
  crmUrl: string
  /** Organisation ids whose accounts may claim a computer with no owner. Empty: nobody can claim. Never logged or shown. */
  claimOrganizations: readonly string[]
  graceMs: number
  /** Also hold [::1] on the server's port. Off unless the file says so: Build's launcher counts any listener of the server that is not on 127.0.0.1 as a bind violation and stops the server. */
  holdIpv6: boolean
  /** Where the service that lends Claude subscriptions is (https, or loopback for a test). Absent: that feature is off. */
  subscriptionServiceUrl: string | null
  /** The raw `update` part of the file (where the update service is), read when a request needs it. */
  update?: unknown
}

/** The subscription service's address: https, or http on this computer for a test; anything else counts as no setting. */
function serviceUrlOf(value: unknown): string | null {
  try {
    const url = new URL(String(value))
    const loopback = ['localhost', '127.0.0.1'].includes(url.hostname)
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url.origin : null
  } catch {
    return null
  }
}

export function readLocalEntryConfig(profile: string): LocalEntryConfig | null {
  const path = join(profile, LOCAL_ENTRY_SWITCH_FILE)
  if (!existsSync(path)) {
    return null
  }
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) as Record<
      string,
      unknown
    >
    const crm = new URL(String(raw.crmUrl))
    const loopbackCrm = ['localhost', '127.0.0.1'].includes(crm.hostname)
    if (crm.protocol !== 'https:' && !(crm.protocol === 'http:' && loopbackCrm)) {
      return null
    }
    const hosts = Array.isArray(raw.hosts)
      ? raw.hosts.filter((h): h is string => typeof h === 'string')
      : []
    const grace = typeof raw.graceMinutes === 'number' ? raw.graceMinutes : 60
    return {
      crmUrl: crm.origin,
      claimOrganizations: parseClaimOrganizations(raw.claimOrganizations).ids,
      hosts,
      strictHosts: raw.strictHosts === true,
      graceMs: Math.min(Math.max(grace, 1), 24 * 60) * 60_000,
      holdIpv6: raw.holdIpv6 === true,
      subscriptionServiceUrl: serviceUrlOf(raw.subscriptionServiceUrl),
      update: raw.update
    }
  } catch {
    return null
  }
}

/**
 * Why one name per port: browsers share a host's cookies between its ports, and the owner runs several Orca ports side by side.
 * On a name from the list (https, never loopback) the cookie is `__Host-`: Secure, Path=/, no Domain, so it belongs to that one name.
 */
export function entryCookieName(request: IncomingMessage): string {
  const port = parseHostHeader(request.headers.host)?.port
  return isLoopbackHostHeader(request.headers.host)
    ? `orca_le_${port || '80'}`
    : `__Host-orca_le_${port || '443'}`
}

export function cookieOf(request: IncomingMessage): string | null {
  const name = entryCookieName(request)
  const matches = (request.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
  return matches.length === 1 ? matches[0].slice(name.length + 1) : null
}

export function entryCookie(
  request: IncomingMessage,
  value: string,
  maxAgeSeconds: number
): string {
  const secure = isLoopbackHostHeader(request.headers.host) ? '' : ' Secure;'
  return `${entryCookieName(request)}=${value}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=${maxAgeSeconds}`
}

export function send(
  response: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string | number | string[]> = {}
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

export type BodyReader = (
  request: IncomingMessage
) => Promise<Record<string, unknown> | null | 'busy'>
export type BodyLimits = { timeoutMs: number; maxConcurrent: number }

/** Why: a program on this computer can open many sign-in requests and send none of the body; a short time and a cap on
 *  bodies read at once keep the server's connections free for the owner. 'busy' = the cap is reached. */
export function createBodyReader(
  limits: BodyLimits = { timeoutMs: 5000, maxConcurrent: 32 }
): BodyReader {
  let reading = 0
  return async (request) => {
    if (!/^application\/json\s*(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
      return null
    }
    if (reading >= limits.maxConcurrent) {
      return 'busy'
    }
    reading += 1
    const timer = setTimeout(() => request.destroy(), limits.timeoutMs)
    try {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of request) {
        size += (chunk as Buffer).length
        if (size > BODY_LIMIT) {
          return null
        }
        chunks.push(chunk as Buffer)
      }
      const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    } finally {
      clearTimeout(timer)
      reading -= 1
    }
  }
}

/** The page's own secret, sent as a header: the cookie alone proves nothing. */
export const bindMatches = (session: { bindHash?: string }, request: IncomingMessage): boolean => {
  const sent = request.headers[BIND_HEADER]
  const want = session.bindHash
  if (typeof sent !== 'string' || sent.length > 128 || !want) {
    return false
  }
  const have = createHash('sha256').update(sent).digest()
  return timingSafeEqual(have, Buffer.from(want, 'base64url'))
}
