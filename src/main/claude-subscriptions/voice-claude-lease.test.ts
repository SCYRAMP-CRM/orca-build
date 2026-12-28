import { describe, expect, it, vi } from 'vitest'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import { VoiceClaudeLease, voiceClaudeMessage } from './voice-claude-lease'

const token = (letter: string): string => `sk-ant-oat01-${letter.repeat(40)}`
const PASS = 'made-up-pass-made-up-pass-made-up-pass'

/** A stand-in CRM (the pass) and service (the leases), with only what a voice talk touches. */
function world() {
  const state = {
    free: ['a', 'b'] as string[],
    held: null as string | null,
    allowed: true,
    order: { action: 'continue', reason: null as string | null, stopNow: false },
    down: false,
    released: [] as string[],
    calls: [] as string[]
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  const fetchStandIn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    state.calls.push(`${method} ${new URL(url).pathname}`)
    if (state.down) {
      throw new Error('down')
    }
    if (url.endsWith('/v1/org/claude-pool/pass')) {
      return json(200, { pass: PASS, expiresIn: 86400 })
    }
    const path = new URL(url).pathname.replace('/v1/org/claude-pool', '')
    if (path === '/leases' && method === 'POST') {
      if (!state.allowed) {
        return json(403, { code: 'NOT_ALLOWED' })
      }
      const next = state.free[0]
      if (!next) {
        return json(409, { code: 'NONE_FREE', nextFreeAt: Date.now() + 60_000 })
      }
      state.held = next
      return json(200, { leaseId: 'lease-1', subscription: { id: next, name: `Sub ${next}` }, token: token(next) })
    }
    if (path === '/leases/lease-1/usage') {
      return json(200, state.order)
    }
    if (path === '/leases/lease-1/switch') {
      const body = JSON.parse(String(init?.body))
      if (body.reason === 'limit' || body.reason === 'off') {
        state.free = state.free.filter((id) => id !== state.held)
      }
      const next = state.free.find((id) => id !== state.held) ?? (body.reason === 'near_full' ? undefined : state.free[0])
      if (!next) {
        return json(409, { code: 'NONE_FREE', nextFreeAt: null })
      }
      state.held = next
      return json(200, { leaseId: 'lease-1', subscription: { id: next, name: `Sub ${next}` }, token: token(next) })
    }
    if (path === '/leases/lease-1' && method === 'DELETE') {
      state.released.push('lease-1')
      return json(200, { ok: true })
    }
    return json(404, { code: 'NOT_FOUND' })
  })
  return { state, fetchStandIn }
}

function lease() {
  const { state, fetchStandIn } = world()
  const tokens: string[] = []
  const stops: string[] = []
  const talk = new VoiceClaudeLease({
    credential: () => ({
      id: 'sign-in',
      cookie: 'crm_token=MADEUP',
      crmUrl: 'https://crm.example',
      serviceUrl: 'https://service.example',
      displayName: 'Person'
    }),
    fetch: fetchStandIn as unknown as typeof fetch,
    passes: new ClaudeSubscriptionPasses({
      fetch: fetchStandIn as unknown as typeof fetch,
      now: Date.now
    }),
    talkId: 'talk-1',
    computer: () => 'this-pc',
    onToken: (t) => tokens.push(t),
    onStop: (m) => stops.push(m),
    renewMs: 10 * 60_000
  })
  return { talk, state, tokens, stops }
}

describe('a voice talk borrows its Claude subscription like a chat does', () => {
  it('takes a token at the start and gives the lease back at the end', async () => {
    const { talk, state, tokens } = lease()
    expect(await talk.start()).toEqual({ ok: true, subscription: 'Sub a' })
    expect(tokens).toEqual([token('a')])
    await talk.end()
    await talk.end()
    expect(state.released).toEqual(['lease-1'])
  })

  it('says so in plain words when the person is not allowed or nothing is free, and holds nothing', async () => {
    const refused = lease()
    refused.state.allowed = false
    const a = await refused.talk.start()
    expect(a).toMatchObject({ ok: false, reason: 'not-allowed' })
    expect((a as { message: string }).message).toMatch(/not been given access/)
    expect(refused.tokens).toEqual([])

    const none = lease()
    none.state.free = []
    const b = await none.talk.start()
    expect(b).toMatchObject({ ok: false, reason: 'none-free' })
    expect((b as { message: string }).message).toMatch(/No Claude subscription is free/)
    expect(none.state.released).toEqual([])
  })

  it('renewal moves to a new token when the service says so', async () => {
    const { talk, state, tokens, stops } = lease()
    await talk.start()
    await talk.renew()
    expect(tokens).toEqual([token('a')])
    state.order = { action: 'switch', reason: 'near_full', stopNow: false }
    await talk.renew()
    expect(tokens).toEqual([token('a'), token('b')])
    expect(stops).toEqual([])
  })

  it('renewal ends the talk with a message when the service stops it', async () => {
    const { talk, state, stops } = lease()
    await talk.start()
    state.order = { action: 'stop', reason: 'not_allowed', stopNow: false }
    await talk.renew()
    expect(stops).toHaveLength(1)
    expect(stops[0]).toMatch(/not been given access/)
    await vi.waitFor(() => expect(state.released).toEqual(['lease-1']))
  })

  it('a subscription turned off with nothing else free ends the talk', async () => {
    const { talk, state, stops } = lease()
    state.free = ['a']
    await talk.start()
    state.order = { action: 'switch', reason: 'off', stopNow: true }
    await talk.renew()
    expect(stops).toHaveLength(1)
  })

  it('a service that does not answer leaves the talk on its token', async () => {
    const { talk, state, tokens, stops } = lease()
    await talk.start()
    state.down = true
    await talk.renew()
    expect(stops).toEqual([])
    expect(tokens).toEqual([token('a')])
  })

  it('a full subscription moves the talk, or ends it when nothing else is free', async () => {
    const moved = lease()
    await moved.talk.start()
    await moved.talk.limitReached(Date.now() + 3_600_000)
    expect(moved.tokens).toEqual([token('a'), token('b')])

    const stuck = lease()
    stuck.state.free = ['a']
    await stuck.talk.start()
    await stuck.talk.limitReached()
    expect(stuck.stops).toHaveLength(1)
    expect(stuck.stops[0]).toMatch(/No Claude subscription is free/)
  })

  it('never puts a token in a message', () => {
    for (const reason of ['not-allowed', 'none-free', 'not-signed-in', 'service-unavailable'] as const) {
      expect(voiceClaudeMessage(reason, null, false)).not.toMatch(/sk-ant/)
      expect(voiceClaudeMessage(reason, null, true)).not.toMatch(/sk-ant/)
    }
  })
})
