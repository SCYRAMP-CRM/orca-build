import { describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import { claudeSubscriptionPreferredClient } from './claude-subscription-preferred'

const SESSION = 'crm_token=MADEUP_SESSION'
const CSRF = 'ab'.repeat(32)
const OWN_ID = '00000000-0000-4000-8000-0000000000aa'
const SUB_ID = '00000000-0000-4000-8000-0000000000bb'

const credential = (
  patch: Partial<ClaudeSubscriptionCredential> = {}
): ClaudeSubscriptionCredential => ({
  id: 'sign-in',
  cookie: SESSION,
  crmUrl: 'https://crm.example.test',
  serviceUrl: 'https://service.example.test',
  displayName: 'person',
  userId: OWN_ID,
  ...patch
})

type Call = { url: string; init: RequestInit }
const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function crm(answerPut: () => Response | Promise<Response>, meBody: unknown = { admin: true }) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input)
    calls.push({ url, init })
    if (url.endsWith('/v1/auth/csrf-token')) {
      return json(200, { csrfToken: CSRF })
    }
    if (url.endsWith('/v1/org/claude-pool/me')) {
      return json(200, meBody)
    }
    return answerPut()
  })
  return { calls, client: claudeSubscriptionPreferredClient({ fetch: fetchMock as never }) }
}

const header = (call: Call, name: string): string | undefined =>
  (call.init.headers as Record<string, string>)[name]

describe('saving the person’s choice of subscription in the CRM', () => {
  it('sends only the person’s own id and only `preferred`, with the CRM sign-in and its CSRF pair', async () => {
    const test = crm(() => json(200, { ok: true }))
    expect(await test.client.save(credential(), SUB_ID)).toBe('saved')
    const put = test.calls.find((call) => call.init.method === 'PUT')!
    expect(put.url).toBe(`https://crm.example.test/v1/org/claude-pool/admin/people/${OWN_ID}`)
    expect(JSON.parse(String(put.init.body))).toEqual({ preferred: SUB_ID })
    expect(String(put.init.body)).not.toContain('allowed')
    expect(header(put, 'cookie')).toBe(`${SESSION}; crm_csrf=${CSRF}`)
    expect(header(put, 'x-csrf-token')).toBe(CSRF)
    expect(put.init.redirect).toBe('error')
    // Nothing goes to the subscription service: it has no such route.
    expect(test.calls.every((call) => !call.url.includes('service.example.test'))).toBe(true)
  })

  it('sends null for Automatic', async () => {
    const test = crm(() => json(200, { ok: true }))
    await test.client.save(credential(), null)
    const put = test.calls.find((call) => call.init.method === 'PUT')!
    expect(String(put.init.body)).toBe('{"preferred":null}')
  })

  it('takes the id from the sign-in, and sends nothing when the sign-in has none', async () => {
    const test = crm(() => json(200, { ok: true }))
    expect(await test.client.save(credential({ userId: undefined }), SUB_ID)).toBe('failed')
    expect(test.calls).toHaveLength(0)
  })

  it('says not-administrator for the CRM’s 403 NOT_ADMIN, and failed for any other refusal or fault', async () => {
    const refused = crm(() => json(403, { error: 'x', code: 'NOT_ADMIN' }))
    expect(await refused.client.save(credential(), SUB_ID)).toBe('not-administrator')
    for (const answer of [
      () => json(403, { error: 'Invalid CSRF token' }),
      () => json(404, { code: 'NOT_FOUND' }),
      () => json(503, { code: 'DB_BUSY' }),
      () => {
        throw new Error('network')
      }
    ]) {
      expect(await crm(answer).client.save(credential(), SUB_ID)).toBe('failed')
    }
  })

  it('does not send the change when no CSRF token could be had', async () => {
    const calls: string[] = []
    const client = claudeSubscriptionPreferredClient({
      fetch: (async (input: string | URL | Request) => {
        calls.push(String(input))
        return json(401, {})
      }) as never
    })
    expect(await client.save(credential(), SUB_ID)).toBe('failed')
    expect(calls.every((url) => url.endsWith('/csrf-token'))).toBe(true)
  })
})

describe('whether the CRM calls the sign-in its administrator', () => {
  it('reads it from the CRM’s own answer, with a plain GET', async () => {
    const test = crm(() => json(500, {}), { admin: false })
    expect(await test.client.administrator(credential())).toBe(false)
    expect(test.calls).toHaveLength(1)
    expect(test.calls[0]!.init.method ?? 'GET').toBe('GET')
    expect(header(test.calls[0]!, 'cookie')).toBe(SESSION)
    expect(await crm(() => json(500, {}), { admin: true }).client.administrator(credential())).toBe(
      true
    )
  })

  it('says null when it cannot tell', async () => {
    expect(await crm(() => json(500, {}), {}).client.administrator(credential())).toBeNull()
    const down = claudeSubscriptionPreferredClient({
      fetch: (async () => {
        throw new Error('network')
      }) as never
    })
    expect(await down.administrator(credential())).toBeNull()
  })
})
