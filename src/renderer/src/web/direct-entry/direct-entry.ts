import { PAIRING_INPUT_MAX_CHARACTERS } from '../../../../shared/remote-runtime/pairing/mobile-pairing-protocol-limits'
import { parseWebPairingInput, type WebPairingOffer } from '../pairing/web-pairing'

import { entryBindHeader } from './local-entry-bind'

export const DIRECT_ENTRY_PATH = '/orca-connect'

const RESPONSE_MAX_CHARACTERS = 16 * 1024
const REQUEST_TIMEOUT_MS = 15_000
const DEFAULT_RETRY_SECONDS = 3
const MAX_RETRY_SECONDS = 30
const BASE64URL_CODE = /^[A-Za-z0-9_-]+={0,2}$/
const JSON_CONTENT_TYPE = /^application\/json\s*(;|$)/i

export type DirectEntryPage = Pick<Location, 'origin' | 'protocol' | 'host'>

/** `entry`: the answer came from a host that has the CRM entry (its own answer codes), so the pairing card is never the fallback. */
export type DirectEntryOutcome =
  | { kind: 'offer'; offer: WebPairingOffer; entry: boolean }
  /** 429 or 503: the host is busy and says when to ask again. */
  | { kind: 'busy'; retryAfterSeconds: number; entry: boolean }
  /** The host wants the owner's CRM sign-in first (the page shows it and asks again). */
  | { kind: 'sign-in' }
  /** Everything else (no endpoint, denied, bad answer, network error): the normal pairing card, unless `entry`. */
  | { kind: 'unavailable'; entry: boolean }

const ENTRY_CODES = new Set([
  'sign_in_required',
  'crm_unavailable',
  'server_not_ready',
  'busy',
  'foreign_origin',
  'not_owner',
  'owner_not_confirmed',
  'bad_request',
  'failed',
  'too_many_attempts'
])

export function parseRetryAfterSeconds(header: string | null): number {
  if (!header || !/^\d{1,5}$/.test(header.trim())) {
    return DEFAULT_RETRY_SECONDS
  }
  return Math.min(Math.max(Number(header.trim()), 1), MAX_RETRY_SECONDS)
}

// Why: the code is a runtime credential, so only the one agreed shape (bare base64url v2, runtime
// scope, this page's own host over the page's own scheme) may become a stored pairing.
export function parseDirectEntryOffer(
  code: unknown,
  page: DirectEntryPage
): WebPairingOffer | null {
  if (
    typeof code !== 'string' ||
    code.length === 0 ||
    code.length > PAIRING_INPUT_MAX_CHARACTERS ||
    !BASE64URL_CODE.test(code)
  ) {
    return null
  }
  const offer = parseWebPairingInput(code)
  if (!offer || offer.scope !== 'runtime' || !isSameHostSocket(offer.endpoint, page)) {
    return null
  }
  return offer
}

function isSameHostSocket(endpoint: string, page: DirectEntryPage): boolean {
  const expectedProtocol =
    page.protocol === 'https:' ? 'wss:' : page.protocol === 'http:' ? 'ws:' : null
  try {
    const url = new URL(endpoint)
    return (
      expectedProtocol !== null &&
      url.protocol === expectedProtocol &&
      url.host === page.host &&
      url.username === '' &&
      url.password === ''
    )
  } catch {
    return false
  }
}

function entryCodeOf(bodyText: string | null): string | null {
  if (bodyText === null) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(bodyText)
    const code = parsed && typeof parsed === 'object' ? (parsed as { code?: unknown }).code : null
    return typeof code === 'string' && ENTRY_CODES.has(code) ? code : null
  } catch {
    return null
  }
}

export function interpretDirectEntryResponse(
  page: DirectEntryPage,
  response: { status: number; contentType: string | null; retryAfter: string | null },
  bodyText: string | null
): DirectEntryOutcome {
  const code = entryCodeOf(bodyText)
  if (response.status === 429 || response.status === 503) {
    return {
      kind: 'busy',
      retryAfterSeconds: parseRetryAfterSeconds(response.retryAfter),
      entry: code !== null
    }
  }
  if (response.status === 401 && code === 'sign_in_required') {
    return { kind: 'sign-in' }
  }
  if (
    response.status !== 200 ||
    !response.contentType ||
    !JSON_CONTENT_TYPE.test(response.contentType) ||
    bodyText === null
  ) {
    return { kind: 'unavailable', entry: code !== null }
  }
  try {
    const parsed: unknown = JSON.parse(bodyText)
    // `access` is the host's own name for it; `pairing` is what older hosts (the Dev connector, the bootstrap) still answer.
    const record = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
    const offer = parseDirectEntryOffer(record.access ?? record.pairing ?? null, page)
    return offer
      ? { kind: 'offer', offer, entry: record.access !== undefined }
      : { kind: 'unavailable', entry: record.access !== undefined }
  } catch {
    return { kind: 'unavailable', entry: false }
  }
}

async function readBoundedText(response: Response): Promise<string | null> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > RESPONSE_MAX_CHARACTERS) {
    return null
  }
  if (!response.body) {
    const text = await response.text()
    return text.length <= RESPONSE_MAX_CHARACTERS ? text : null
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      return text + decoder.decode()
    }
    text += decoder.decode(value, { stream: true })
    if (text.length > RESPONSE_MAX_CHARACTERS) {
      void reader.cancel()
      return null
    }
  }
}

export async function requestDirectEntryOffer(
  page: DirectEntryPage,
  fetchImpl: typeof fetch = fetch
): Promise<DirectEntryOutcome> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetchImpl(`${page.origin}${DIRECT_ENTRY_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...entryBindHeader() },
      body: '{}',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal
    })
    const bodyText = await readBoundedText(response)
    return interpretDirectEntryResponse(
      page,
      {
        status: response.status,
        contentType: response.headers.get('content-type'),
        retryAfter: response.headers.get('retry-after')
      },
      bodyText
    )
  } catch {
    return { kind: 'unavailable', entry: false }
  } finally {
    clearTimeout(timer)
  }
}

/** After any answer that is not a connection, a sign-in request or a busy wait: with the CRM entry the page shows
 *  "cannot reach the CRM, try again", never the pairing card. `expected`: this browser signed in here before. */
export function entryHostGaveUp(
  attempt: { kind: string; entry?: boolean },
  expected: boolean
): boolean {
  return expected || attempt.entry === true
}
