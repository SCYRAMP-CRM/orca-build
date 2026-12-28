import { describe, expect, it, vi } from 'vitest'
import {
  ClaudeSubscriptionBrokerClient,
  type ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'

const SERVICE = 'https://service.example.test'
const POOL = '/v1/org/claude-pool'
const CRM = 'http://127.0.0.1:19610'
const credential: ClaudeSubscriptionCredential = {
  id: 'sign-in-1',
  cookie: 'crm_token=MADEUP-SESSION',
  crmUrl: CRM,
  serviceUrl: SERVICE,
  displayName: 'Person'
}
const token = 'sk-ant-oat01-MADEUP_one_000000000000000000'
const passNumber = (n: number): string => `made-up-pass-number-${n}-0000000000`

type Call = { url: string; method: string; headers: Record<string, string>; body?: string }

/** The CRM hands out numbered passes; `acceptFrom` is the first pass number the service accepts. */
function setup(
  answer: (call: Call) => { status: number; body: unknown },
  options: {
    clock?: { at: number; perAttempt: number }
    acceptFrom?: number
    crmPassStatus?: number
    /** The CRM refuses (401) every pass after this many have been given. */
    crmEndsAfter?: number
    /** A Retry-After header on every answer of the service. */
    retryAfter?: string
  } = {}
) {
  const clock = options.clock ?? { at: 0, perAttempt: 0 }
  const calls: Call[] = []
  const waits: number[] = []
  let issued = 0
  let signedIn: ClaudeSubscriptionCredential | null = credential
  const fetchStandIn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      ...(typeof init?.body === 'string' ? { body: init.body } : {})
    }
    calls.push(call)
    if (call.url === `${CRM}/v1/org/claude-pool/pass`) {
      if (
        options.crmPassStatus ||
        (options.crmEndsAfter !== undefined && issued >= options.crmEndsAfter)
      ) {
        return new Response('{}', { status: options.crmPassStatus ?? 401 })
      }
      issued += 1
      return new Response(JSON.stringify({ pass: passNumber(issued), expiresIn: 86_400 }), {
        status: 200
      })
    }
    clock.at += clock.perAttempt
    const number = Number(/number-(\d+)-/.exec(call.headers.authorization ?? '')?.[1] ?? 0)
    if (number < (options.acceptFrom ?? 1)) {
      return new Response(JSON.stringify({ code: 'PASS_REFUSED' }), { status: 401 })
    }
    const { status, body } = answer(call)
    return new Response(JSON.stringify(body), {
      status,
      ...(options.retryAfter ? { headers: { 'retry-after': options.retryAfter } } : {})
    })
  })
  const passes = new ClaudeSubscriptionPasses({
    fetch: fetchStandIn as unknown as typeof fetch,
    now: () => clock.at
  })
  const client = new ClaudeSubscriptionBrokerClient({
    fetch: fetchStandIn as unknown as typeof fetch,
    credential: () => signedIn,
    passes,
    now: () => clock.at,
    wait: async (ms) => {
      waits.push(ms)
      clock.at += ms
    },
    random: () => 0.5
  })
  const toService = () => calls.filter((call) => call.url.startsWith(SERVICE))
  const toCrm = () => calls.filter((call) => call.url.startsWith(CRM))
  return { client, calls, waits, toService, toCrm, passes, signOut: () => (signedIn = null) }
}

const grant = { leaseId: 'l1', subscription: { id: 's1', name: 'One' }, token }
const usage = {
  calls: 0,
  fiveHourPercent: null,
  weekPercent: null,
  fiveHourResetsAt: null,
  weekResetsAt: null
}

describe('the subscription service routes', () => {
  it('reads the list with a pass, and sends no cookie and no change token', async () => {
    const test = setup(() => ({ status: 200, body: { allowed: true, subscriptions: [] } }))
    expect(await test.client.access()).toEqual({
      ok: true,
      value: { allowed: true, preferred: null, subscriptions: [] }
    })
    expect(test.toService()).toHaveLength(1)
    expect(test.toService()[0]).toMatchObject({
      url: `${SERVICE}${POOL}/me`,
      method: 'GET',
      headers: { authorization: `Bearer ${passNumber(1)}` }
    })
    for (const call of test.toService()) {
      expect(Object.keys(call.headers).map((name) => name.toLowerCase())).not.toContain('cookie')
      expect(JSON.stringify(call)).not.toContain('MADEUP-SESSION')
      expect(JSON.stringify(call)).not.toMatch(/csrf/i)
    }
  })

  it('reads the person’s chosen subscription from the list, and nothing odd as one', async () => {
    const chosen = setup(() => ({
      status: 200,
      body: { allowed: true, preferred: 'sub-1', subscriptions: [] }
    }))
    expect(await chosen.client.access()).toMatchObject({ ok: true, value: { preferred: 'sub-1' } })
    const odd = setup(() => ({
      status: 200,
      body: { allowed: true, preferred: { id: 1 }, subscriptions: [] }
    }))
    expect(await odd.client.access()).toMatchObject({ ok: true, value: { preferred: null } })
  })

  it('asks the CRM for the pass with the CRM session, once, and keeps it for the next calls', async () => {
    const test = setup(() => ({ status: 200, body: grant }))
    await test.client.lease({ chatId: 'c1', computer: 'pc' })
    await test.client.lease({ chatId: 'c2', computer: 'pc' })
    expect(test.toCrm()).toHaveLength(1)
    expect(test.toCrm()[0]!.headers.cookie).toBe(credential.cookie)
    expect(test.toService().map((call) => call.url)).toEqual([
      `${SERVICE}${POOL}/leases`,
      `${SERVICE}${POOL}/leases`
    ])
  })

  it('asks for a new pass about a day later, when an hour of the old one is left', async () => {
    const clock = { at: 0, perAttempt: 0 }
    const test = setup(() => ({ status: 200, body: grant }), { clock })
    await test.client.lease({ chatId: 'c1', computer: 'pc' })
    clock.at += 22 * 3_600_000
    await test.client.lease({ chatId: 'c1', computer: 'pc' })
    expect(test.toCrm()).toHaveLength(1)
    clock.at += 90 * 60_000
    await test.client.lease({ chatId: 'c1', computer: 'pc' })
    expect(test.toCrm()).toHaveLength(2)
    expect(test.toService().at(-1)!.headers.authorization).toBe(`Bearer ${passNumber(2)}`)
  })

  it('on a refusal asks the CRM once for a new pass and goes on with it', async () => {
    const test = setup(() => ({ status: 200, body: grant }), { acceptFrom: 2 })
    expect((await test.client.lease({ chatId: 'c1', computer: 'pc' })).ok).toBe(true)
    expect(test.toCrm()).toHaveLength(2)
    expect(test.toService()).toHaveLength(2)
  })

  it('treats a second refusal as not allowed, and then does not ask again for a while', async () => {
    const test = setup(() => ({ status: 200, body: grant }), { acceptFrom: 99 })
    expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'NOT_ALLOWED'
    })
    expect(test.toCrm()).toHaveLength(2)
    const sent = test.calls.length
    expect(await test.client.access()).toMatchObject({ ok: false, code: 'NOT_ALLOWED' })
    expect(test.calls).toHaveLength(sent)
  })

  it('keeps the port of the service address the settings name (https://subscriptions.scyramp.com:8443) in every call', async () => {
    const real = 'https://subscriptions.scyramp.com:8443'
    const test = setup(() => ({ status: 200, body: { allowed: true, subscriptions: [] } }))
    credential.serviceUrl = real
    try {
      await test.client.access()
      expect(test.calls.map((call) => call.url)).toContain(`${real}${POOL}/me`)
    } finally {
      credential.serviceUrl = SERVICE
    }
  })

  it('leaves a chat on its own login when the CRM gives no pass or the service is not named', async () => {
    const noPass = setup(() => ({ status: 200, body: grant }), { crmPassStatus: 401 })
    expect(await noPass.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'UNAVAILABLE'
    })
    expect(noPass.toService()).toHaveLength(0)
    const unset = setup(() => ({ status: 200, body: grant }))
    credential.serviceUrl = null
    try {
      expect(await unset.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
        code: 'UNAVAILABLE'
      })
      expect(unset.calls).toHaveLength(0)
    } finally {
      credential.serviceUrl = SERVICE
    }
  })

  it('says not signed in when the service refuses the pass and the CRM refuses a new one because the session is over', async () => {
    const test = setup(() => ({ status: 200, body: grant }), { acceptFrom: 99, crmEndsAfter: 1 })
    expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'NOT_SIGNED_IN'
    })
    // a CRM that is only unreachable is not that
    const down = setup(() => ({ status: 200, body: grant }), { crmPassStatus: 503 })
    expect(await down.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      code: 'UNAVAILABLE'
    })
  })

  it('says not allowed when the CRM refuses the pass (stopped, or an agent token), and does not ask again for a while', async () => {
    const test = setup(() => ({ status: 200, body: grant }), { crmPassStatus: 403 })
    expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'NOT_ALLOWED'
    })
    expect(await test.client.access()).toMatchObject({ code: 'NOT_ALLOWED' })
    expect(test.toCrm()).toHaveLength(1)
    expect(test.toService()).toHaveLength(0)
  })

  it('uses the own login when the CRM has no pass (not signed in, not set up), and asks again only after a short pause', async () => {
    for (const status of [401, 503]) {
      const clock = { at: 0, perAttempt: 0 }
      const test = setup(() => ({ status: 200, body: grant }), { crmPassStatus: status, clock })
      expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
        ok: false,
        code: 'UNAVAILABLE'
      })
      await test.client.access()
      expect(test.toCrm()).toHaveLength(1)
      clock.at += 31_000
      await test.client.access()
      expect(test.toCrm()).toHaveLength(2)
      expect(test.toService()).toHaveLength(0)
    }
  })

  it('names a 429 as too many failures and a 503 by the service’s own code', async () => {
    const many = setup(() => ({ status: 429, body: {} }))
    expect(await many.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      code: 'TOO_MANY'
    })
    for (const code of ['DB_DOWN', 'POOL_PENDING']) {
      const test = setup(() => ({ status: 503, body: { code } }))
      expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({ code })
      expect(test.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(1)
    }
  })

  it('carries the Retry-After of a 429, names 408 TOO_SLOW and 413 by the service’s code or status, and never retries them', async () => {
    const many = setup(() => ({ status: 429, body: { code: 'TOO_MANY' } }), { retryAfter: '1' })
    expect(await many.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      code: 'TOO_MANY',
      retryAfterMs: 1_000
    })
    expect(many.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(1)
    for (const [status, code] of [
      [408, 'TOO_SLOW'],
      [413, undefined]
    ] as const) {
      const test = setup(() => ({ status, body: code ? { code } : {} }))
      const reply = await test.client.lease({ chatId: 'c1', computer: 'pc' })
      expect(reply).toMatchObject({ ok: false, code: code ?? 'UNAVAILABLE' })
      expect(test.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(1)
    }
  })

  it('keeps the service’s own error codes, and a free-again time', async () => {
    const none = setup(() => ({ status: 409, body: { code: 'NONE_FREE', nextFreeAt: 5_000 } }))
    expect(await none.client.lease({ chatId: 'c1', computer: 'pc' })).toEqual({
      ok: false,
      code: 'NONE_FREE',
      nextFreeAt: 5_000
    })
    const refused = setup(() => ({ status: 403, body: { code: 'NOT_ALLOWED' } }))
    expect(await refused.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'NOT_ALLOWED'
    })
  })

  it('takes nothing that is not the shape of a token, and nothing without a sign-in', async () => {
    const odd = setup(() => ({ status: 200, body: { ...grant, token: 'not a token; rm -rf' } }))
    expect(await odd.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'UNAVAILABLE'
    })
    const out = setup(() => ({ status: 200, body: grant }))
    out.signOut()
    expect(await out.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'UNAVAILABLE'
    })
    expect(out.calls).toHaveLength(0)
  })

  it('gives a lease back with the sign-in that has just ended', async () => {
    const test = setup(() => ({ status: 200, body: { ok: true } }))
    test.signOut()
    const ended = { ...credential, cookie: 'crm_token=ENDED' }
    expect((await test.client.release('l 1', ended)).ok).toBe(true)
    expect(test.toService().at(-1)).toMatchObject({
      method: 'DELETE',
      url: `${SERVICE}${POOL}/leases/l%201`
    })
    expect(test.toCrm().at(-1)!.headers.cookie).toBe('crm_token=ENDED')
  })

  it('reads the order of a usage report', async () => {
    const test = setup(() => ({
      status: 200,
      body: { action: 'switch', reason: 'near_full', stopNow: false }
    }))
    expect(await test.client.report('l1', { ...usage, fiveHourPercent: 96 })).toEqual({
      ok: true,
      value: { action: 'switch', reason: 'near_full', stopNow: false }
    })
  })

  it('names a 404 as a released lease whatever its body says', async () => {
    const test = setup(() => ({ status: 404, body: { action: 'stop', reason: 'released' } }))
    expect(await test.client.report('l1', usage)).toEqual({
      ok: false,
      code: 'NOT_FOUND',
      nextFreeAt: null
    })
  })

  it('asks a start again, after a short wait, while the service answers DB_BUSY, and then goes on with the answer', async () => {
    let busy = 2
    const test = setup(() =>
      busy-- > 0
        ? { status: 503, body: { error: 'busy', code: 'DB_BUSY' } }
        : { status: 200, body: grant }
    )
    expect((await test.client.lease({ chatId: 'c1', computer: 'pc' })).ok).toBe(true)
    expect(test.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(3)
    expect(test.waits).toEqual([400, 400])
  })

  it('asks a switch again too, but never a usage check or a release', async () => {
    const test = setup(() => ({ status: 503, body: { error: 'busy', code: 'DB_BUSY' } }))
    expect(await test.client.switch('l1', { reason: 'off' })).toMatchObject({ code: 'DB_BUSY' })
    expect(test.toService().filter((call) => call.url.endsWith('/switch'))).toHaveLength(3)
    await test.client.report('l1', usage)
    await test.client.release('l1')
    expect(test.toService().filter((call) => /\/usage$|\/leases\/l1$/.test(call.url))).toHaveLength(
      2
    )
  })

  it('gives up on a busy service when the whole attempt would take longer than the budget', async () => {
    // Each answer takes 3.4 s, as the slowest busy answer: a second try fits in 6 s, a third does not.
    const test = setup(() => ({ status: 503, body: { code: 'DB_BUSY' } }), {
      clock: { at: 0, perAttempt: 3400 }
    })
    expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({
      ok: false,
      code: 'DB_BUSY'
    })
    expect(test.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(2)
  })

  it('does not ask again for any other refusal', async () => {
    for (const [status, code] of [
      [409, 'NONE_FREE'],
      [403, 'NOT_ALLOWED'],
      [403, 'CLAUDE_BLOCKED'],
      [503, 'TOKEN_KEY_MISSING'],
      [500, 'TOKEN_UNDECRYPTABLE']
    ] as const) {
      const test = setup(() => ({ status, body: { code } }))
      expect(await test.client.lease({ chatId: 'c1', computer: 'pc' })).toMatchObject({ code })
      expect(test.toService().filter((call) => call.url.endsWith('/leases'))).toHaveLength(1)
    }
  })
})
