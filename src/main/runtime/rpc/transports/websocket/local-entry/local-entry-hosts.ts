// Why: a web page on another site, or a DNS name that points at this computer, can reach a loopback port
// like any program can. The Host and Origin the browser sends are what tells those apart from the owner's own tab.
import type { IncomingHttpHeaders } from 'node:http'

export type HostPolicy = {
  /** Extra DNS names (with port) this server is reached by, e.g. its tailnet name. */
  hosts: readonly string[]
  /** Refuse every DNS name that is neither loopback, an IP address nor in `hosts` (stops DNS rebinding). */
  strictHosts: boolean
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/

/** `name:port` or `[v6]:port` lowercased, or null when the header is not a plain host. */
export function parseHostHeader(raw: string | undefined): { name: string; port: string } | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 270) {
    return null
  }
  const text = raw.toLowerCase()
  const match = /^(?:\[([0-9a-f:.]+)\]|([a-z0-9.-]+))(?::(\d{1,5}))?$/.exec(text)
  if (!match) {
    return null
  }
  const name = match[1] ?? match[2]
  if (!name || (match[2] !== undefined && !IPV4.test(name) && !NAME.test(name))) {
    return null
  }
  return { name, port: match[3] ?? '' }
}

export function isLoopbackName(name: string): boolean {
  return name === 'localhost' || name === '::1' || /^127(?:\.\d{1,3}){3}$/.test(name)
}

export function isLoopbackHostHeader(raw: string | undefined): boolean {
  const host = parseHostHeader(raw)
  return host !== null && isLoopbackName(host.name)
}

/** Loopback names, IP addresses and the configured names. Anything else is a DNS name nobody set up here. */
export function hostAllowed(raw: string | undefined, policy: HostPolicy): boolean {
  const host = parseHostHeader(raw)
  if (!host) {
    return false
  }
  if (isLoopbackName(host.name) || IPV4.test(host.name) || host.name.includes(':')) {
    return true
  }
  const full = host.port ? `${host.name}:${host.port}` : host.name
  return policy.hosts.some((entry) => entry.toLowerCase() === full)
}

/**
 * A name from the configured list, exactly (`name` or `name:port`, lower case): the CRM sign-in alone opens Orca there for the
 * recorded owner. Never a loopback name, an IP address or anything the list does not spell out.
 */
export function isEntryHost(raw: string | undefined, policy: HostPolicy): boolean {
  const host = parseHostHeader(raw)
  if (!host || isLoopbackName(host.name) || IPV4.test(host.name) || host.name.includes(':')) {
    return false
  }
  const full = host.port ? `${host.name}:${host.port}` : host.name
  return policy.hosts.some((entry) => entry.toLowerCase() === full)
}

/**
 * Where a request for the CRM screens is made, or null when the screens must refuse it. A loopback Host (this computer
 * itself): plain http, and only a sign-in made there counts (`sessionHost` undefined). A name from the list, spelled exactly:
 * https on that name, and only a sign-in made on that same name counts. Anything else (an unlisted name, an IP address, a
 * Host that is not a plain host) is null.
 */
export function screenPlaceOf(
  raw: string | undefined,
  policy: HostPolicy
): { origin: string; sessionHost: string | undefined } | null {
  const host = parseHostHeader(raw)
  if (!host || typeof raw !== 'string') {
    return null
  }
  if (isLoopbackName(host.name)) {
    return { origin: `http://${raw.toLowerCase()}`, sessionHost: undefined }
  }
  if (!isEntryHost(raw, policy)) {
    return null
  }
  return { origin: `https://${raw.toLowerCase()}`, sessionHost: raw.toLowerCase() }
}

/**
 * The address the page was opened on, named by the page in `x-orca-entry-address` (a bridge rewrites Host, so the server cannot
 * see it): exactly one value, exactly a name of the list. Absent: the Host itself. Anything else: null (refused).
 */
export function entryAddressOf(headers: IncomingHttpHeaders, policy: HostPolicy): string | null {
  const named = headers['x-orca-entry-address']
  if (named === undefined) {
    return typeof headers.host === 'string' && isEntryHost(headers.host, policy)
      ? headers.host.toLowerCase()
      : null
  }
  return typeof named === 'string' && named === named.toLowerCase() && isEntryHost(named, policy)
    ? named
    : null
}

/** No Origin (a program, not a page) passes; a page passes only when it was loaded from this very host. */
export function originMatchesHost(headers: IncomingHttpHeaders): boolean {
  const origin = headers.origin
  if (origin === undefined) {
    return true
  }
  if (typeof origin !== 'string' || typeof headers.host !== 'string') {
    return false
  }
  try {
    const url = new URL(origin)
    return (
      ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) &&
      url.host.toLowerCase() === headers.host.toLowerCase()
    )
  } catch {
    return false
  }
}

/** Every WebSocket upgrade: a page on another origin never connects to a loopback server, and strict hosts apply. */
export function upgradeAllowed(headers: IncomingHttpHeaders, policy: HostPolicy): boolean {
  if (policy.strictHosts && !hostAllowed(headers.host, policy)) {
    return false
  }
  return !(isLoopbackHostHeader(headers.host) || policy.strictHosts) || originMatchesHost(headers)
}

/** A request that changes something, or asks for a credential, must come from a page of this host. */
export function sameSiteWrite(headers: IncomingHttpHeaders): boolean {
  const site = headers['sec-fetch-site']
  return (
    typeof headers.origin === 'string' &&
    originMatchesHost(headers) &&
    (site === undefined || site === 'same-origin')
  )
}
