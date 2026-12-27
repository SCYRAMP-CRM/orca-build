import { describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'

const credential: ClaudeSubscriptionCredential = {
  id: 'sign-in-1',
  cookie: 'crm_token=MADEUP',
  crmUrl: 'http://127.0.0.1:19610',
  serviceUrl: 'https://service.example.test',
  displayName: 'Person'
}

function setup(answer: () => Response) {
  let at = 0
  const fetchStandIn = vi.fn(async () => answer())
  const passes = new ClaudeSubscriptionPasses({
    fetch: fetchStandIn as unknown as typeof fetch,
    now: () => at
  })
  return { passes, fetchStandIn, advance: (ms: number) => (at += ms) }
}
const good = () =>
  new Response(JSON.stringify({ pass: 'made-up-pass-0000000000000000', expiresIn: 86_400 }))

describe('the subscription pass', () => {
  it('asks the CRM once for several callers at the same moment', async () => {
    const test = setup(good)
    const all = await Promise.all([1, 2, 3, 4].map(() => test.passes.get(credential)))
    expect(new Set(all)).toEqual(new Set(['made-up-pass-0000000000000000']))
    expect(test.fetchStandIn).toHaveBeenCalledTimes(1)
  })

  it('keeps a day-long pass for about a day, and renews a short one after half of its life, not at every call', async () => {
    const day = setup(good)
    await day.passes.get(credential)
    day.advance(22 * 3_600_000)
    await day.passes.get(credential)
    expect(day.fetchStandIn).toHaveBeenCalledTimes(1)
    day.advance(2 * 3_600_000)
    await day.passes.get(credential)
    expect(day.fetchStandIn).toHaveBeenCalledTimes(2)
    // a pass of one hour (the shortest the CRM gives): asked again after thirty minutes, and not before
    const hour = setup(
      () =>
        new Response(JSON.stringify({ pass: 'made-up-pass-0000000000000000', expiresIn: 3_600 }))
    )
    await hour.passes.get(credential)
    hour.advance(29 * 60_000)
    await hour.passes.get(credential)
    await hour.passes.get(credential)
    expect(hour.fetchStandIn).toHaveBeenCalledTimes(1)
    hour.advance(2 * 60_000)
    await hour.passes.get(credential)
    expect(hour.fetchStandIn).toHaveBeenCalledTimes(2)
  })

  it('asks the CRM from the server only: no Origin and no Sec-Fetch header on the request', async () => {
    const seen: Record<string, string>[] = []
    const passes = new ClaudeSubscriptionPasses({
      fetch: (async (_url: string, init?: RequestInit) => {
        seen.push((init?.headers ?? {}) as Record<string, string>)
        return good()
      }) as unknown as typeof fetch,
      now: () => 0
    })
    await passes.get(credential)
    const names = Object.keys(seen[0]!).map((name) => name.toLowerCase())
    expect(names).toEqual(['cookie'])
    expect(names.some((name) => name === 'origin' || name.startsWith('sec-fetch'))).toBe(false)
  })

  it('does not take a 403 NOT_FROM_A_WEBSITE for a refusal of the person: it waits a little and asks again', async () => {
    const test = setup(
      () => new Response(JSON.stringify({ code: 'NOT_FROM_A_WEBSITE' }), { status: 403 })
    )
    expect(await test.passes.get(credential)).toBeNull()
    expect(test.passes.refused(credential.id)).toBe(false)
    test.advance(31_000)
    expect(await test.passes.get(credential)).toBeNull()
    expect(test.fetchStandIn).toHaveBeenCalledTimes(2)
    // a stop of the person (any other 403) is a refusal, and not asked again for a while
    const blocked = setup(
      () => new Response(JSON.stringify({ code: 'CLAUDE_BLOCKED' }), { status: 403 })
    )
    expect(await blocked.passes.get(credential)).toBeNull()
    expect(blocked.passes.refused(credential.id)).toBe(true)
  })

  it('takes nothing that is not a pass, and nothing when the CRM refuses', async () => {
    expect(
      await setup(() => new Response(JSON.stringify({ pass: 'x y; z' }))).passes.get(credential)
    ).toBeNull()
    expect(await setup(() => new Response('{}', { status: 401 })).passes.get(credential)).toBeNull()
    expect(await setup(() => new Response('not json')).passes.get(credential)).toBeNull()
  })

  it('is refused for a while after the service refused it twice, and forgets everything when the sign-in is gone', async () => {
    const test = setup(good)
    await test.passes.get(credential)
    test.passes.markRefused(credential.id)
    expect(test.passes.refused(credential.id)).toBe(true)
    expect(await test.passes.get(credential)).toBeNull()
    expect(test.fetchStandIn).toHaveBeenCalledTimes(1)
    test.advance(11 * 60_000)
    expect(test.passes.refused(credential.id)).toBe(false)
    expect(await test.passes.get(credential)).not.toBeNull()
    test.passes.markRefused(credential.id)
    test.passes.drop(credential.id)
    expect(test.passes.refused(credential.id)).toBe(false)
  })
})
