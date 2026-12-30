// Why: the owner must be able to install a repair from the page even when the CRM sign-in is broken or not done yet.
// Build's update service (its own loopback port) only answers a request that carries the owner's Tailscale login,
// the tailnet host name and its origin. Tailscale Serve adds those for the owner's own tailnet browser (that path never
// reaches this server). A browser on this computer has none of them, so this relay checks that the request is truly
// local and then repeats it to the service with those three values from the owner's own settings. It answers nothing
// else: no sign-in, owner name, e-mail or page data is read or sent here.
import { readFile } from 'node:fs/promises'
import {
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse
} from 'node:http'
import { dirname, join } from 'node:path'
import { send } from './local-entry-http'
import { isLoopbackName, parseHostHeader } from './local-entry-hosts'

export const UPDATE_PATH = '/orca-update'

const COMMIT = /^[a-f0-9]{40}$/
const LOGIN = /^[\x21-\x7e]{1,256}$/
const SERVICE_HOST =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*:\d{1,5}$/
const REQUEST_JSON = '{}'
const BODY_TIMEOUT_MS = 5_000
const SERVICE_TIMEOUT_MS = 60_000
const MAX_RESPONSE_BYTES = 8_192
const MAX_IN_FLIGHT = 4
const MAX_BODY_READS = 16
const DEFAULT_SERVICE_PORT = 16793
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
// Headers a proxy or Tailscale adds. A request that carries any of them did not come straight from a browser here.
const FORWARDING = [
  'forwarded',
  'via',
  'x-real-ip',
  'x-client-ip',
  'true-client-ip',
  'cf-connecting-ip',
  'x-original-forwarded-for'
]

export type UpdateTarget = { port: number; host: string; login: string }

const readJson = async (path: string): Promise<Record<string, unknown> | null> => {
  try {
    const parsed: unknown = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function validTarget(port: unknown, host: unknown, login: unknown): UpdateTarget | null {
  if (
    typeof port !== 'number' ||
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    typeof host !== 'string' ||
    !SERVICE_HOST.test(host.toLowerCase()) ||
    typeof login !== 'string' ||
    !LOGIN.test(login) ||
    !login.includes('@')
  ) {
    return null
  }
  return { port, host: host.toLowerCase(), login }
}

/**
 * Where the update service is and who it lets in. The `update` block of crm-entry.json wins (`false` switches the relay
 * off). Without it the same facts are read, read-only, from the files that start the service next to this profile
 * (`<app>\support\release\browser-update.config.json` and `<app>\support\bootstrap\config-build.json`).
 */
export async function resolveUpdateTarget(
  profile: string,
  block: unknown
): Promise<UpdateTarget | null> {
  if (block === false) {
    return null
  }
  if (block && typeof block === 'object' && !Array.isArray(block)) {
    const own = block as Record<string, unknown>
    return validTarget(own.port ?? DEFAULT_SERVICE_PORT, own.host, own.login)
  }
  const support = join(dirname(profile), 'app', 'support')
  const service = await readJson(join(support, 'release', 'browser-update.config.json'))
  const bootstrap = await readJson(join(support, 'bootstrap', 'config-build.json'))
  return validTarget(service?.port, bootstrap?.allowedHost, service?.ownerLogin)
}

/** A request made by a page of this computer's own server: a loopback socket, a local Host, the same origin, no proxy. */
type EntryRequest = Pick<IncomingMessage, 'headers' | 'rawHeaders'> & {
  socket: Pick<IncomingMessage['socket'], 'localAddress' | 'remoteAddress'>
}
export function isTrulyLocalRequest(request: EntryRequest): boolean {
  const { localAddress, remoteAddress } = request.socket
  const host = request.headers.host
  const parsed = parseHostHeader(host)
  if (
    !localAddress ||
    !remoteAddress ||
    !LOOPBACK_ADDRESSES.has(localAddress) ||
    !LOOPBACK_ADDRESSES.has(remoteAddress) ||
    !parsed ||
    // Only this computer's own names: a name of the settings list (a bridge, Tailscale Serve) never counts as local, even from a loopback socket.
    !isLoopbackName(parsed.name) ||
    !headerOnce(request, 'host') ||
    !headerOnce(request, 'origin') ||
    request.headers.origin !== `http://${host}` ||
    (request.headers['sec-fetch-site'] !== undefined &&
      request.headers['sec-fetch-site'] !== 'same-origin')
  ) {
    return false
  }
  return !carriesForwarding(request.headers, request.rawHeaders)
}

function headerOnce(request: EntryRequest, name: string): boolean {
  let count = 0
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    if (request.rawHeaders[index].toLowerCase() === name) {
      count += 1
    }
  }
  return count === 1
}

function carriesForwarding(headers: IncomingHttpHeaders, rawHeaders: string[]): boolean {
  if (FORWARDING.some((name) => headers[name] !== undefined)) {
    return true
  }
  for (let index = 0; index < rawHeaders.length; index += 2) {
    const name = rawHeaders[index].toLowerCase()
    if (name.startsWith('x-forwarded-') || name.startsWith('tailscale-')) {
      return true
    }
  }
  return false
}

/** The only requests the service is asked: its own three actions, nothing else in the address. */
export function validatedServicePath(target: string): string | null {
  const [path, query = ''] = target.split('?')
  if (path !== UPDATE_PATH || target.length > 128) {
    return null
  }
  const params = new URLSearchParams(query)
  const action = params.get('action')
  const commit = params.get('commit')
  if (action === 'apply' && params.size === 2 && commit !== null && COMMIT.test(commit)) {
    return `${UPDATE_PATH}?action=apply&commit=${commit}`
  }
  if (params.size === 1 && (action === 'status' || action === 'check')) {
    return `${UPDATE_PATH}?action=${action}`
  }
  return null
}

async function readEmptyJsonBody(request: IncomingMessage): Promise<boolean> {
  if (
    !/^application\/json\s*(?:;\s*charset=utf-8\s*)?$/i.test(
      request.headers['content-type'] ?? ''
    ) ||
    request.headers['content-length'] !== String(REQUEST_JSON.length) ||
    request.headers['transfer-encoding'] !== undefined
  ) {
    return false
  }
  const timer = setTimeout(() => request.destroy(), BODY_TIMEOUT_MS)
  try {
    let body = ''
    for await (const chunk of request) {
      body += (chunk as Buffer).toString('utf8')
      if (body.length > REQUEST_JSON.length) {
        return false
      }
    }
    return body === REQUEST_JSON
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

type ServiceStatus = {
  current: string | null
  latest: string | null
  phase: 'idle' | 'staging' | 'restarting' | 'failed'
  message?: string
}

/** Only the fields the page shows are passed on; anything else the service sent (a name, an address) is dropped. */
function statusFrom(text: string): ServiceStatus | null {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') {
    return null
  }
  const { current, latest, phase, message } = value as Record<string, unknown>
  const commit = (field: unknown): string | null | undefined =>
    field === null || field === undefined
      ? null
      : typeof field === 'string' && COMMIT.test(field)
        ? field
        : undefined
  const safeCurrent = commit(current)
  const safeLatest = commit(latest)
  if (
    safeCurrent === undefined ||
    safeLatest === undefined ||
    (phase !== 'idle' && phase !== 'staging' && phase !== 'restarting' && phase !== 'failed') ||
    (message !== undefined && (typeof message !== 'string' || message.length > 2048))
  ) {
    return null
  }
  return {
    current: safeCurrent,
    latest: safeLatest,
    phase,
    ...(message === undefined ? {} : { message })
  }
}

function callService(
  target: UpdateTarget,
  path: string
): Promise<{ status: number; text: string; json: boolean }> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(
      {
        hostname: '127.0.0.1',
        port: target.port,
        path,
        method: 'POST',
        // A proxy setting in the environment must never see the owner's identity header.
        agent: false,
        signal: AbortSignal.timeout(SERVICE_TIMEOUT_MS),
        headers: {
          Host: target.host,
          Origin: `https://${target.host}`,
          'Tailscale-User-Login': target.login,
          'Content-Type': 'application/json',
          'Content-Length': REQUEST_JSON.length
        }
      },
      (reply) => {
        const chunks: Buffer[] = []
        let size = 0
        reply.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_RESPONSE_BYTES) {
            reply.destroy(new Error('too large'))
            return
          }
          chunks.push(chunk)
        })
        reply.on('error', reject)
        reply.on('end', () =>
          resolve({
            status: reply.statusCode ?? 502,
            text: Buffer.concat(chunks).toString('utf8'),
            json: /^application\/json/i.test(String(reply.headers['content-type'] ?? ''))
          })
        )
      }
    )
    outgoing.once('error', reject)
    outgoing.end(REQUEST_JSON)
  })
}

/** `profile` is the server's profile folder; `block` gives the `update` part of the entry file at the moment of the request. */
export function createUpdateRelay(args: { profile: string; block: () => unknown }) {
  let inFlight = 0
  let reading = 0
  return async function relay(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!isTrulyLocalRequest(request)) {
      return send(response, 403, { code: 'not_local' })
    }
    const servicePath = validatedServicePath(request.url ?? '')
    if (!servicePath) {
      return send(response, 400, { code: 'bad_request' })
    }
    // A program on this computer can open many requests and send no body: the reads are capped and short.
    if (reading >= MAX_BODY_READS) {
      return send(response, 429, { code: 'busy' }, { 'Retry-After': 2 })
    }
    reading += 1
    const well = await readEmptyJsonBody(request).finally(() => (reading -= 1))
    if (!well) {
      return send(response, 400, { code: 'bad_request' })
    }
    const target = await resolveUpdateTarget(args.profile, await args.block())
    // The service must be another process: never this server's own port (a loop), never a port the entry cannot name.
    if (!target || target.port === request.socket.localPort) {
      return send(response, 404, { code: 'not_found' })
    }
    if (inFlight >= MAX_IN_FLIGHT) {
      return send(response, 429, { code: 'busy' }, { 'Retry-After': 2 })
    }
    inFlight += 1
    try {
      const reply = await callService(target, servicePath)
      if (reply.status === 409) {
        return send(response, 409, { code: 'check_first' })
      }
      const status = reply.status === 200 && reply.json ? statusFrom(reply.text) : null
      if (!status) {
        return send(response, 502, { code: 'update_unavailable' })
      }
      send(response, 200, status)
    } catch {
      if (!response.headersSent) {
        send(response, 502, { code: 'update_unavailable' })
      }
    } finally {
      inFlight -= 1
    }
  }
}
