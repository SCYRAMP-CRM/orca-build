import { describe, expect, it } from 'vitest'
import {
  interpretDirectEntryResponse,
  parseDirectEntryOffer,
  parseRetryAfterSeconds,
  requestDirectEntryOffer,
  type DirectEntryPage
} from './direct-entry'

const page: DirectEntryPage = {
  origin: 'https://desktop.example.ts.net:16789',
  protocol: 'https:',
  host: 'desktop.example.ts.net:16789'
}

function encode(overrides: Record<string, unknown> = {}): string {
  const offer = {
    v: 2,
    endpoint: 'wss://desktop.example.ts.net:16789',
    deviceToken: 'device-token',
    publicKeyB64: 'public-key',
    scope: 'runtime',
    ...overrides
  }
  return Buffer.from(JSON.stringify(offer), 'utf-8').toString('base64url')
}

describe('direct entry offer', () => {
  it('accepts a bare base64url runtime offer for this page host over wss', () => {
    expect(parseDirectEntryOffer(encode(), page)).toMatchObject({
      endpoint: 'wss://desktop.example.ts.net:16789',
      scope: 'runtime'
    })
  })

  it('rejects offers that are not runtime scope', () => {
    expect(parseDirectEntryOffer(encode({ scope: 'mobile' }), page)).toBeNull()
    expect(parseDirectEntryOffer(encode({ scope: undefined }), page)).toBeNull()
  })

  it('rejects an endpoint that is not this page host and protocol', () => {
    for (const endpoint of [
      'wss://attacker.example',
      'wss://desktop.example.ts.net:16790',
      'wss://desktop.example.ts.net',
      'ws://desktop.example.ts.net:16789',
      'wss://user:pw@desktop.example.ts.net:16789',
      'wss://desktop.example.ts.net:16789.evil.example'
    ]) {
      expect(parseDirectEntryOffer(encode({ endpoint }), page)).toBeNull()
    }
  })

  it('refuses plain ws on an https page and wss on a plain http page', () => {
    const plain: DirectEntryPage = {
      origin: 'http://127.0.0.1:50000',
      protocol: 'http:',
      host: '127.0.0.1:50000'
    }
    expect(
      parseDirectEntryOffer(encode({ endpoint: 'ws://127.0.0.1:50000' }), plain)
    ).not.toBeNull()
    expect(parseDirectEntryOffer(encode({ endpoint: 'wss://127.0.0.1:50000' }), plain)).toBeNull()
  })

  it('accepts only the bare base64url code, never a link or another value type', () => {
    const code = encode()
    expect(parseDirectEntryOffer(`orca://pair?code=${code}`, page)).toBeNull()
    expect(parseDirectEntryOffer(`https://x.example/#pairing=${code}`, page)).toBeNull()
    expect(parseDirectEntryOffer({ v: 2 }, page)).toBeNull()
    expect(parseDirectEntryOffer('', page)).toBeNull()
    expect(parseDirectEntryOffer(null, page)).toBeNull()
  })
})

describe('direct entry response', () => {
  const json = 'application/json; charset=utf-8'
  const answer = (status: number, retryAfter: string | null = null, body: unknown = {}) =>
    interpretDirectEntryResponse(
      page,
      { status, contentType: json, retryAfter },
      JSON.stringify(body)
    )

  it('turns a valid answer into an offer and everything else into the normal card', () => {
    expect(answer(200, null, { pairing: encode() }).kind).toBe('offer')
    expect(answer(200, null, { pairing: { v: 2 } }).kind).toBe('unavailable')
    expect(answer(200, null, {}).kind).toBe('unavailable')
    expect(answer(200, null, { pairing: encode({ scope: 'mobile' }) }).kind).toBe('unavailable')
    const raw = (text: string | null) =>
      interpretDirectEntryResponse(page, { status: 200, contentType: json, retryAfter: null }, text)
    expect(raw('not json')).toEqual({ kind: 'unavailable', entry: false })
    expect(raw(null)).toEqual({ kind: 'unavailable', entry: false })
  })

  it('maps statuses: 429 and 503 are busy, all others unavailable', () => {
    expect(answer(429, '7')).toEqual({ kind: 'busy', retryAfterSeconds: 7, entry: false })
    expect(answer(503, '7')).toEqual({ kind: 'busy', retryAfterSeconds: 7, entry: false })
    expect(answer(503)).toEqual({ kind: 'busy', retryAfterSeconds: 3, entry: false })
    // Why a valid offer inside: only the status, not the offer checks, may refuse these.
    for (const status of [400, 403, 404, 405, 500, 302]) {
      expect(answer(status, '7', { pairing: encode() }).kind).toBe('unavailable')
    }
  })

  it("asks for the CRM sign-in only on the host's own 401 sign_in_required answer", () => {
    expect(answer(401, undefined, { code: 'sign_in_required' })).toEqual({ kind: 'sign-in' })
    // A host with no words for a signed-out browser (the Dev connector) says a bare 401: also the sign-in.
    expect(answer(401, undefined, null)).toEqual({ kind: 'sign-in' })
    expect(answer(401, undefined, { code: 'something_else' }).kind).toBe('sign-in')
    expect(answer(403, undefined, { code: 'sign_in_required' }).kind).toBe('unavailable')
  })

  it('treats a 200 that is not JSON as an absent endpoint', () => {
    const validBody = JSON.stringify({ pairing: encode() })
    for (const contentType of ['text/html', null]) {
      expect(
        interpretDirectEntryResponse(
          page,
          { status: 200, contentType, retryAfter: null },
          validBody
        )
      ).toEqual({ kind: 'unavailable', entry: false })
    }
  })

  it('bounds Retry-After', () => {
    expect(parseRetryAfterSeconds('3')).toBe(3)
    expect(parseRetryAfterSeconds('0')).toBe(1)
    expect(parseRetryAfterSeconds('99999')).toBe(30)
    expect(parseRetryAfterSeconds('Wed, 21 Oct 2026 07:28:00 GMT')).toBe(3)
    expect(parseRetryAfterSeconds(null)).toBe(3)
  })
})

describe('direct entry request', () => {
  const respond =
    (text: string, headers: Record<string, string> = {}): typeof fetch =>
    async () =>
      new Response(text, {
        status: 200,
        headers: { 'content-type': 'application/json', ...headers }
      })
  // Why a valid offer inside: only the size bounds, not the offer checks, may reject these.
  const body = (pad: string) => JSON.stringify({ pairing: encode(), pad })

  it('posts the agreed same-origin request', async () => {
    let seen: { url: Parameters<typeof fetch>[0]; init?: RequestInit } | null = null
    const fetchImpl: typeof fetch = async (url, init) => {
      seen = { url, init }
      return new Response(body(''), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    }
    expect((await requestDirectEntryOffer(page, fetchImpl)).kind).toBe('offer')
    expect(seen).toMatchObject({
      url: `${page.origin}/orca-connect`,
      init: {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        credentials: 'same-origin',
        cache: 'no-store'
      }
    })
  })

  it('bounds the body by declared and by streamed size, and survives network errors', async () => {
    expect(await requestDirectEntryOffer(page, respond(body('A'.repeat(20_000))))).toEqual({
      kind: 'unavailable',
      entry: false
    })
    expect(
      await requestDirectEntryOffer(page, respond(body(''), { 'content-length': '20000' }))
    ).toEqual({ kind: 'unavailable', entry: false })
    const offline: typeof fetch = async () => {
      throw new TypeError('network')
    }
    expect(await requestDirectEntryOffer(page, offline)).toEqual({
      kind: 'unavailable',
      entry: false
    })
  })
})

describe('the pairing card is never the fallback of a CRM entry host', () => {
  const json = 'application/json; charset=utf-8'
  const ask = (status: number, body: unknown, type: string | null = json) =>
    interpretDirectEntryResponse(
      page,
      { status, contentType: type, retryAfter: null },
      typeof body === 'string' ? body : JSON.stringify(body)
    )

  it('knows an entry host by its own answer codes, whatever the status', () => {
    expect(ask(503, { code: 'crm_unavailable' })).toMatchObject({ kind: 'busy', entry: true })
    expect(ask(429, { code: 'busy' })).toMatchObject({ kind: 'busy', entry: true })
    expect(ask(500, { code: 'failed' })).toMatchObject({ kind: 'unavailable', entry: true })
    expect(ask(403, { code: 'foreign_origin' })).toMatchObject({ kind: 'unavailable', entry: true })
    expect(ask(502, '<html>bad gateway</html>', 'text/html')).toMatchObject({ entry: false })
    expect(ask(200, 'not json')).toMatchObject({ kind: 'unavailable', entry: false })
  })

})

describe('what the host says is wrong is kept, not turned into "cannot reach the CRM"', () => {
  const answer = (status: number, code: string | null, retryAfter: string | null = null) =>
    interpretDirectEntryResponse(
      page,
      { status, contentType: 'application/json', retryAfter },
      code ? JSON.stringify({ code }) : ''
    )

  it('keeps the reason of a busy answer and waits for the time it names', () => {
    expect(answer(503, 'helper_needs_admin', '12')).toEqual({
      kind: 'busy',
      retryAfterSeconds: 12,
      entry: true,
      reason: 'helper_needs_admin'
    })
    expect(answer(429, 'rate_limited', '7')).toMatchObject({ kind: 'busy', reason: 'rate_limited' })
    expect(answer(503, 'crm_unavailable')).toMatchObject({
      kind: 'busy',
      reason: 'crm_unavailable'
    })
  })

  it('does not wait for a helper that is not running or failed: it says so at once', () => {
    expect(answer(503, 'helper_down')).toEqual({
      kind: 'unavailable',
      entry: true,
      reason: 'helper_down'
    })
    expect(answer(503, 'helper_unavailable')).toEqual({
      kind: 'unavailable',
      entry: true,
      reason: 'helper_unavailable'
    })
  })

  it('names no reason for an answer it does not know, and an old host stays an old host', () => {
    expect(answer(503, null)).toEqual({ kind: 'busy', retryAfterSeconds: 3, entry: false })
    expect(answer(503, 'something_else')).toEqual({
      kind: 'busy',
      retryAfterSeconds: 3,
      entry: false
    })
  })
})
