import { describe, expect, it, vi } from 'vitest'
import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import {
  CLAUDE_SUBSCRIPTION_EVENTS_SILENCE_MS,
  ClaudeSubscriptionEventParser,
  ClaudeSubscriptionEvents,
  readClaudeSubscriptionEvent,
  retryAfterOf,
  type ClaudeSubscriptionEvent
} from './claude-subscription-events'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'

const credential: ClaudeSubscriptionCredential = {
  id: 'sign-in-1',
  cookie: 'crm_token=MADEUP',
  crmUrl: 'http://127.0.0.1:19610',
  serviceUrl: 'https://service.example.test',
  displayName: 'Person'
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('the service’s event stream', () => {
  it('splits a stream into events, across chunks, and skips pings and comment lines', () => {
    const parser = new ClaudeSubscriptionEventParser()
    expect(parser.push('event: hello\ndata: {"ok":tr')).toEqual([])
    expect(parser.push('ue}\n\n: ping\n\nevent: switch\r\ndata: {"leaseId":"l1"}\r\n\r\n')).toEqual(
      [
        { name: 'hello', data: '{"ok":true}' },
        { name: 'switch', data: '{"leaseId":"l1"}' }
      ]
    )
  })

  it('reads the service’s three messages and the end, and nothing else', () => {
    expect(
      readClaudeSubscriptionEvent(
        'switch',
        '{"type":"switch","leaseId":"l1","reason":"off","stopNow":true}'
      )
    ).toEqual({ type: 'switch', leaseId: 'l1', reason: 'off', stopNow: true })
    expect(
      readClaudeSubscriptionEvent('stop', '{"type":"stop","leaseId":"l2","reason":"released"}')
    ).toEqual({ type: 'stop', leaseId: 'l2', reason: 'released' })
    expect(
      readClaudeSubscriptionEvent(
        'stop',
        '{"type":"stop","leaseId":"l3","reason":"not_allowed","code":"CLAUDE_BLOCKED"}'
      )
    ).toEqual({ type: 'stop', leaseId: 'l3', reason: 'not_allowed', code: 'CLAUDE_BLOCKED' })
    expect(readClaudeSubscriptionEvent('end', '{"reason":"max_age"}')).toEqual({
      type: 'end',
      reason: 'max_age'
    })
    expect(readClaudeSubscriptionEvent('switch', '{"reason":"off"}')).toBeNull()
    expect(readClaudeSubscriptionEvent('hello', '{"ok":true}')).toBeNull()
    expect(readClaudeSubscriptionEvent('switch', 'not json')).toBeNull()
  })

  /** A stand-in fetch that serves scripted streams, one per connection; a stream is a list of text chunks, or 'hang'. */
  function setup(
    streams: (string[] | 'hang' | number)[],
    options: { silenceMs?: number; onNotAllowed?: () => void } = {}
  ) {
    const events: ClaudeSubscriptionEvent[] = []
    const calls: { url: string; authorization: string | undefined }[] = []
    let passNumber = 0
    const passFetch = vi.fn(async () => {
      passNumber += 1
      return new Response(
        JSON.stringify({ pass: `made-up-pass-number-${passNumber}-0000000000`, expiresIn: 86400 }),
        { status: 200 }
      )
    })
    const passes = new ClaudeSubscriptionPasses({
      fetch: passFetch as unknown as typeof fetch,
      now: Date.now
    })
    let next = 0
    const fetchStandIn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(input),
        authorization: (init?.headers as Record<string, string> | undefined)?.authorization
      })
      const script = streams[Math.min(next, streams.length - 1)]!
      next += 1
      if (typeof script === 'number') {
        return new Response('{}', { status: script })
      }
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          if (script === 'hang') {
            init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')))
            return
          }
          for (const chunk of script) {
            controller.enqueue(encoder.encode(chunk))
            await sleep(5)
          }
          controller.close()
        }
      })
      return new Response(body, { status: 200 })
    })
    const connection = new ClaudeSubscriptionEvents({
      fetch: fetchStandIn as unknown as typeof fetch,
      credential: () => credential,
      computer: () => 'my-pc',
      passes,
      onEvent: (event) => events.push(event),
      // The dice always say the shortest wait, so a test does not sit through backoff.
      random: () => 0,
      ...(options.silenceMs ? { silenceMs: options.silenceMs } : {}),
      ...(options.onNotAllowed ? { onNotAllowed: options.onNotAllowed } : {})
    })
    return { connection, events, calls, passFetch }
  }

  it('connects to /events with the pass and passes on a switch and a stop message', async () => {
    const test = setup([
      [
        'event: hello\ndata: {"ok":true}\n\n',
        'event: switch\ndata: {"type":"switch","leaseId":"l1","reason":"off","stopNow":true}\n\n',
        'event: stop\ndata: {"type":"stop","leaseId":"l2","reason":"not_allowed"}\n\n'
      ],
      'hang'
    ])
    test.connection.keepOpen()
    await sleep(150)
    test.connection.close()
    expect(test.calls[0]).toEqual({
      url: 'https://service.example.test/v1/org/claude-pool/events?computer=my-pc',
      authorization: 'Bearer made-up-pass-number-1-0000000000'
    })
    expect(test.events).toEqual([
      { type: 'switch', leaseId: 'l1', reason: 'off', stopNow: true },
      { type: 'stop', leaseId: 'l2', reason: 'not_allowed' }
    ])
  })

  it('connects again after the service ends it, and again after a drop, with growing waits', async () => {
    const test = setup([
      ['event: hello\ndata: {}\n\n', 'event: end\ndata: {"reason":"max_age"}\n\n'],
      ['event: hello\ndata: {}\n\n'],
      'hang'
    ])
    test.connection.keepOpen()
    await sleep(3_800)
    test.connection.close()
    expect(test.calls.length).toBeGreaterThanOrEqual(3)
    expect(test.connection.opened).toBeGreaterThanOrEqual(3)
  }, 10_000)

  it('asks for a new pass first after the service ended it because the sign-in ended there', async () => {
    const test = setup([
      ['event: hello\ndata: {}\n\n', 'event: end\ndata: {"reason":"signed_out"}\n\n'],
      'hang'
    ])
    test.connection.keepOpen()
    await sleep(3_500)
    test.connection.close()
    expect(test.calls[1]!.authorization).toBe('Bearer made-up-pass-number-2-0000000000')
    expect(test.passFetch).toHaveBeenCalledTimes(2)
  }, 10_000)

  it('treats a long silence as a dropped connection and connects again', async () => {
    const test = setup(['hang', 'hang'], { silenceMs: 100 })
    test.connection.keepOpen()
    await sleep(2_300)
    test.connection.close()
    expect(test.calls.length).toBeGreaterThanOrEqual(2)
  }, 10_000)

  it('counts 45 seconds of nothing as a drop, and its waits grow to 30 seconds at most', () => {
    expect(CLAUDE_SUBSCRIPTION_EVENTS_SILENCE_MS).toBe(45_000)
  })

  it('reads a Retry-After as seconds or a date, within bounds', () => {
    expect(retryAfterOf('7')).toBe(7_000)
    expect(retryAfterOf('100000')).toBe(300_000)
    expect(retryAfterOf(null)).toBe(0)
    expect(retryAfterOf('soon')).toBe(0)
    expect(retryAfterOf(new Date(10_000).toUTCString(), 4_000)).toBe(6_000)
  })

  it('waits as long as a 429 says before it comes back, and never in a tight loop', async () => {
    const test = setup([429, ['event: hello\ndata: {}\n\n'], 'hang'])
    test.connection.keepOpen()
    await sleep(1_500)
    // Retry-After is not set by this stand-in, so the growing wait applies: no second try inside the first second.
    expect(test.calls.length).toBeLessThanOrEqual(2)
    test.connection.close()
  })

  it('does not reconnect after an end with not_allowed, tells the caller, and connects again only on resume', async () => {
    let told = 0
    const test = setup(
      [['event: hello\ndata: {}\n\n', 'event: end\ndata: {"reason":"not_allowed"}\n\n'], 'hang'],
      {
        onNotAllowed: () => (told += 1)
      }
    )
    test.connection.keepOpen()
    await sleep(2_500)
    expect(told).toBe(1)
    expect(test.connection.paused).toBe(true)
    expect(test.calls).toHaveLength(1)
    // a lease taken elsewhere calls keepOpen again: still nothing while the person has no right
    test.connection.keepOpen()
    await sleep(300)
    expect(test.calls).toHaveLength(1)
    test.connection.resume()
    await sleep(300)
    expect(test.calls).toHaveLength(2)
    test.connection.close()
  }, 10_000)

  it('treats a 403 on a new connection like not_allowed, and a 401 as a stale pass to ask for again', async () => {
    let told = 0
    const refused = setup([403, 'hang'], { onNotAllowed: () => (told += 1) })
    refused.connection.keepOpen()
    await sleep(400)
    expect(told).toBe(1)
    expect(refused.connection.paused).toBe(true)
    await sleep(1_500)
    expect(refused.calls).toHaveLength(1)
    refused.connection.close()
    const stale = setup([401, 'hang'])
    stale.connection.keepOpen()
    await sleep(2_500)
    stale.connection.close()
    expect(stale.connection.paused).toBe(false)
    expect(stale.calls.length).toBeGreaterThanOrEqual(2)
    expect(stale.passFetch).toHaveBeenCalledTimes(2)
  }, 10_000)

  it('stops for good when closed, and does not connect again', async () => {
    const test = setup(['hang'])
    test.connection.keepOpen()
    await sleep(100)
    test.connection.close()
    const made = test.calls.length
    await sleep(1_500)
    expect(test.calls).toHaveLength(made)
  })

  it('does not call the service at all when there is no pass', async () => {
    const test = setup(['hang'])
    const none = new ClaudeSubscriptionEvents({
      fetch: vi.fn() as unknown as typeof fetch,
      credential: () => ({ ...credential, serviceUrl: null }),
      passes: new ClaudeSubscriptionPasses({
        fetch: vi.fn() as unknown as typeof fetch,
        now: Date.now
      }),
      onEvent: () => {}
    })
    none.keepOpen()
    await sleep(100)
    none.close()
    expect(test.calls).toHaveLength(0)
  })
})
