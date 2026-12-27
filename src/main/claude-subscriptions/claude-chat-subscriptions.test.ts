import { describe, expect, it, vi } from 'vitest'
import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential,
  ClaudeSubscriptionOrder
} from './claude-subscription-broker-client'
import type { ClaudeSubscriptionEvent } from './claude-subscription-events'
import { ClaudeChatSubscriptions, type ClaudeSubscriptionHost } from './claude-chat-subscriptions'

const token = (name: string): string => `sk-ant-oat01-MADEUP_${name}_000000000000000000`

function setup(
  options: { coverage?: 'covered' | 'not-yours' | 'not-covered'; probeMs?: number } = {}
) {
  let now = 1_000_000
  const credential: ClaudeSubscriptionCredential = {
    id: 'sign-in-1',
    cookie: 'crm_token=MADEUP',
    crmUrl: 'http://127.0.0.1:1',
    serviceUrl: 'https://service.example.test',
    displayName: 'person'
  }
  let onEvent: (event: ClaudeSubscriptionEvent) => void = () => {}
  const connection = { keepOpen: vi.fn(), resume: vi.fn(), close: vi.fn() }
  let notAllowed: () => void = () => {}
  const forgetPass = vi.fn()
  let owner: { credential: ClaudeSubscriptionCredential | null; waiting: boolean } = {
    credential: null,
    waiting: false
  }
  let replying = false
  const free = ['one', 'two', 'three']
  let held = 'one'
  const grant = () => ({
    ok: true as const,
    value: { leaseId: 'lease-1', subscription: { id: held, name: held }, token: token(held) }
  })
  const none = () => ({ ok: false as const, code: 'NONE_FREE', nextFreeAt: now + 60_000 })
  const broker = {
    access: vi.fn(async () => ({
      ok: true as const,
      value: { allowed: true, subscriptions: [] }
    })),
    lease: vi.fn(async (input: { subscriptionId?: string }) => {
      if (free.length === 0) {
        return none()
      }
      held = input.subscriptionId ?? (free.includes(held) ? held : free[0]!)
      return grant()
    }),
    switch: vi.fn(async (_id: string, input: { reason: string; subscriptionId?: string }) => {
      if (input.reason === 'limit' || input.reason === 'off') {
        free.splice(free.indexOf(held), 1)
      }
      const next = input.subscriptionId ?? free.find((name) => name !== held)
      if (!next) {
        return none()
      }
      held = next
      return grant()
    }),
    report: vi.fn(async () => ({
      ok: true as const,
      value: { action: 'continue' as const, reason: null, stopNow: false }
    })),
    release: vi.fn(async () => ({ ok: true as const, value: true }))
  }
  const host = {
    coverage: vi.fn(() => options.coverage ?? 'covered'),
    isReplying: vi.fn(() => replying),
    releaseIdleAgent: vi.fn(async () => {}),
    stopAgent: vi.fn(async () => {}),
    usageLimitCut: vi.fn(async () => ({ turnItemId: 'turn-1', turnEndedAt: now })),
    continueReply: vi.fn(async () => {})
  } satisfies ClaudeSubscriptionHost
  const service = new ClaudeChatSubscriptions({
    owner: () => owner,
    broker: broker as unknown as ClaudeSubscriptionBrokerClient,
    forgetPass,
    events: (handlers) => {
      onEvent = handlers.onEvent
      notAllowed = handlers.onNotAllowed
      return connection
    },
    now: () => now,
    computer: () => 'pc',
    settleMs: 0,
    replyCheckMs: 5,
    ...(options.probeMs ? { accessProbeMs: options.probeMs } : {})
  })
  service.bindHost(host)
  const launch = () => service.tokenForLaunch('chat', async () => 'yes')
  return {
    service,
    broker,
    host,
    free,
    launch,
    credential,
    connection,
    forgetPass,
    event: (next: ClaudeSubscriptionEvent) => onEvent(next),
    /** The service ended the connection with not_allowed (or refused a new one with 403). */
    endedNotAllowed: () => notAllowed(),
    setServiceUrl: (url: string | null) => {
      owner = { credential: { ...credential, serviceUrl: url }, waiting: false }
    },
    /** The CRM's answer to the next check, which the five-minute check while a reply runs picks up. */
    order: (next: ClaudeSubscriptionOrder) =>
      broker.report.mockResolvedValueOnce({ ok: true, value: next } as never),
    setReplying: (value: boolean) => (replying = value),
    advance: (ms: number) => (now += ms),
    signIn: () => {
      owner = { credential, waiting: false }
    },
    signOut: () => {
      owner = { credential: null, waiting: false }
    },
    restart: () => {
      owner = { credential: null, waiting: true }
    }
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('team subscriptions for Claude chats from the CRM', () => {
  it('leaves a chat on the own login until the owner is signed in, and says so', async () => {
    const test = setup()
    expect(await test.launch()).toBeNull()
    expect(test.broker.lease).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect((await test.service.status('chat')).problem).toContain('own Claude login')

    test.signIn()
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('never leases for a chat started for someone else', async () => {
    const test = setup({ coverage: 'not-yours' })
    test.signIn()
    expect(await test.launch()).toBeNull()
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect((await test.service.pick('chat', 'two')).chat?.reason).toBe('not-yours')
    expect(test.broker.lease).not.toHaveBeenCalled()
  })

  it('asks again only once a subscription is due free', async () => {
    const test = setup()
    test.signIn()
    const names = test.free.splice(0)
    expect(await test.launch()).toBeNull()
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect(test.broker.lease).toHaveBeenCalledTimes(1)

    test.free.push(...names)
    test.advance(61_000)
    expect(await test.service.agentOutdated('chat')).toBe(true)
  })

  it('moves at the limit and continues the cut reply once', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    expect(test.service.runsOnSubscription('chat')).toBe(true)
    test.service.observe('chat', {
      kind: 'limits',
      fiveHour: { percent: 100, resetsAt: 5_000_000 },
      week: null,
      rejected: { resetsAt: 5_000_000 }
    })
    test.service.observe('chat', { kind: 'reply-ended' })
    await settle()

    expect(test.broker.switch).toHaveBeenCalledWith('lease-1', {
      reason: 'limit',
      resetsAt: 5_000_000
    })
    expect(test.host.continueReply).toHaveBeenCalledTimes(1)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('two'))

    test.service.observe('chat', { kind: 'reply-ended' })
    await settle()
    expect(test.host.continueReply).toHaveBeenCalledTimes(1)
  })

  it('counts a limit as a limit when the usage report already called it nearly full', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValueOnce({
      ok: true,
      value: { action: 'switch', reason: 'near_full', stopNow: false } as never
    })
    test.service.observe('chat', {
      kind: 'limits',
      fiveHour: { percent: 100, resetsAt: 5_000_000 },
      week: null,
      rejected: { resetsAt: 5_000_000 }
    })
    test.service.observe('chat', { kind: 'reply-ended' })
    await settle()
    expect(test.broker.switch.mock.calls.map(([, input]) => input.reason)).toEqual(['limit'])
    expect(test.host.continueReply).toHaveBeenCalledTimes(1)
  })

  it('leaves the limit notice when nothing else is free', async () => {
    const test = setup()
    test.signIn()
    test.free.splice(1)
    await test.launch()
    test.service.observe('chat', { kind: 'reply-ended' })
    await settle()
    expect(test.host.continueReply).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('stops at once and goes on elsewhere when its subscription is turned off', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'off', stopNow: true })
    await settle()
    expect(test.host.stopAgent).toHaveBeenCalledTimes(1)
    expect(test.host.continueReply).toHaveBeenCalledWith('chat', null)
    expect(await test.launch()).toBe(token('two'))
  })

  it('only moves between replies when not told to stop', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'near_full', stopNow: false })
    await settle()
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(test.host.continueReply).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(true)
  })

  it('returns a chat to the own login when access is taken away', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.access.mockResolvedValueOnce({
      ok: true,
      value: { allowed: false, subscriptions: [] }
    })
    test.setReplying(true)
    test.order({ action: 'stop', reason: 'not_allowed', stopNow: false })
    await settle()
    test.setReplying(false)
    expect((await test.service.status('chat')).chat).toMatchObject({
      subscription: null,
      appliesNextReply: true,
      reason: 'not-allowed'
    })
    expect(test.host.continueReply).not.toHaveBeenCalled()

    // Once access is back the old refusal is no longer shown.
    test.advance(61_000)
    expect((await test.service.status('chat')).chat?.reason).toBeNull()
  })

  it('does not stop, release or continue anything from the check before a message, even when told to stop at once', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.order({ action: 'stop', reason: 'not_allowed', stopNow: true })
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(test.host.releaseIdleAgent).not.toHaveBeenCalled()
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(test.host.continueReply).not.toHaveBeenCalled()
  })

  it('uses the own login when the CRM stays busy, and asks again after a short pause, not at every message', async () => {
    const test = setup()
    test.signIn()
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'DB_BUSY',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    expect((await test.service.status('chat')).chat?.reason).toBe('service-unavailable')
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(16_000)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('asks again soon, not after ten minutes, when the service’s database is down or its tables are missing', async () => {
    for (const code of ['DB_DOWN', 'POOL_PENDING']) {
      const test = setup()
      test.signIn()
      test.broker.lease.mockResolvedValueOnce({ ok: false, code, nextFreeAt: null } as never)
      expect(await test.launch()).toBeNull()
      expect(await test.service.agentOutdated('chat')).toBe(false)
      test.advance(16_000)
      expect(await test.service.agentOutdated('chat')).toBe(true)
    }
  })

  it('asks again after 30 s, not ten minutes, when the service did not answer at all (stopped, network down)', async () => {
    const test = setup()
    test.signIn()
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'UNAVAILABLE',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    test.advance(20_000)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(11_000)
    expect(await test.service.agentOutdated('chat')).toBe(true)
  })

  it('asks again only after ten minutes when the CRM has a fault of its own (no key, token unreadable)', async () => {
    const test = setup()
    test.signIn()
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'TOKEN_KEY_MISSING',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    test.advance(5 * 60_000)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(6 * 60_000)
    expect(await test.service.agentOutdated('chat')).toBe(true)
  })

  it('takes a new lease at the next message when the CRM says a switch’s lease is gone (30 days unseen)', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValueOnce({
      ok: true,
      value: { action: 'switch', reason: 'off', stopNow: false }
    } as never)
    test.broker.switch.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_FOUND',
      nextFreeAt: null
    } as never)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
    expect(test.broker.lease).toHaveBeenCalledTimes(2)
  })

  it('when the service ends the connection with not_allowed, looks for access now and then, and on finding it opens the connection and lets the chat ask at once', async () => {
    const test = setup({ probeMs: 25 })
    test.signIn()
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_ALLOWED',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    test.broker.access.mockResolvedValue({
      ok: true,
      value: { allowed: false, subscriptions: [] }
    } as never)
    test.endedNotAllowed()
    await settle()
    expect(test.connection.resume).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.broker.access.mockResolvedValue({
      ok: true,
      value: { allowed: true, subscriptions: [] }
    } as never)
    await settle()
    await settle()
    expect(test.connection.resume).toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('never leaves a chat hanging, whatever the service refuses with: every refusal ends on the own login, at once, and is asked about again later', async () => {
    const refusals = [
      'NOT_SIGNED_IN',
      'NOT_ALLOWED',
      'CLAUDE_BLOCKED',
      'TOO_SLOW',
      'TOO_MANY',
      'TOO_MANY_STREAMS',
      'DB_BUSY',
      'DB_DOWN',
      'POOL_PENDING',
      'TOKEN_KEY_MISSING',
      'TOKEN_UNDECRYPTABLE',
      'NONE_FREE',
      'NOT_FOUND',
      'UNAVAILABLE',
      'SOMETHING_NEW'
    ]
    for (const code of refusals) {
      const test = setup()
      test.signIn()
      if (code === 'NOT_ALLOWED' || code === 'CLAUDE_BLOCKED') {
        test.broker.access.mockResolvedValue({
          ok: true,
          value: { allowed: false, subscriptions: [] }
        } as never)
      }
      test.broker.lease.mockResolvedValueOnce({
        ok: false,
        code,
        nextFreeAt: null,
        retryAfterMs: 1_000
      } as never)
      expect(await test.launch(), code).toBeNull()
      expect(await test.service.agentOutdated('chat'), code).toBe(false)
      const status = await test.service.status('chat')
      expect(status.chat?.subscription, code).toBeNull()
      expect(status.chat?.reason, code).not.toBeUndefined()
      // asked about again once the time for that refusal has passed (the longest is ten minutes)
      test.advance(11 * 60_000)
      expect(await test.service.agentOutdated('chat'), code).toBe(true)
      expect(await test.launch(), code).toBe(token('one'))
    }
  })

  it('opens the service’s connection when a lease is taken, and closes it with the sign-in', async () => {
    const test = setup()
    test.signIn()
    expect(test.connection.resume).not.toHaveBeenCalled()
    await test.launch()
    expect(test.connection.resume).toHaveBeenCalled()
    test.signOut()
    await test.service.signInEnded(test.credential)
    expect(test.connection.close).toHaveBeenCalled()
    expect(test.forgetPass).toHaveBeenCalledWith(test.credential.id)
  })

  it('on the service’s stop-now message asks the service, then stops the agent and goes on elsewhere', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'off', stopNow: true })
    test.event({ type: 'switch', leaseId: 'lease-1', reason: 'off', stopNow: true })
    await settle()
    expect(test.broker.report).toHaveBeenCalled()
    expect(test.host.stopAgent).toHaveBeenCalledTimes(1)
    expect(test.host.continueReply).toHaveBeenCalledWith('chat', null)
    expect(await test.launch()).toBe(token('two'))
  })

  it('does nothing on a message the service’s own answer does not bear out', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    test.event({ type: 'switch', leaseId: 'lease-1', reason: 'off', stopNow: true })
    await settle()
    expect(test.broker.report).toHaveBeenCalled()
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('ignores a message about a lease no chat here holds', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockClear()
    test.event({ type: 'stop', leaseId: 'someone-else', reason: 'not_allowed' })
    await settle()
    expect(test.broker.report).not.toHaveBeenCalled()
  })

  it('moves a chat back to the own login when the service says it is not allowed, even between replies', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.order({ action: 'stop', reason: 'not_allowed', stopNow: false })
    test.event({ type: 'stop', leaseId: 'lease-1', reason: 'not_allowed' })
    await settle()
    expect(test.host.releaseIdleAgent).toHaveBeenCalledWith('chat')
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('says plainly that subscriptions are not set up when no service is named, and leaves chats on the own login', async () => {
    const test = setup()
    test.setServiceUrl(null)
    expect(await test.launch()).toBeNull()
    expect(test.broker.lease).not.toHaveBeenCalled()
    const status = await test.service.status('chat')
    expect(status.signedIn).toBe(false)
    expect(status.problem).toContain('not set up')
  })

  it('gives the lease back when the service says stop, so it no longer counts the chat', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.order({ action: 'stop', reason: 'not_allowed', stopNow: false })
    test.setReplying(true)
    await settle()
    test.setReplying(false)
    expect(test.broker.release).toHaveBeenCalledWith('lease-1')
  })

  it('puts a held chat back on the own login when its CRM session is over (a check says not signed in)', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_SIGNED_IN',
      nextFreeAt: null
    } as never)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect((await test.service.status('chat')).chat).toMatchObject({ subscription: null })
  })

  it('treats a refused pass reported by a check as not allowed', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_ALLOWED',
      nextFreeAt: null
    } as never)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('treats a person stopped in the CRM’s access block like one without access', async () => {
    const test = setup()
    test.signIn()
    test.broker.access.mockResolvedValue({
      ok: true,
      value: { allowed: false, subscriptions: [] }
    } as never)
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'CLAUDE_BLOCKED',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    expect((await test.service.status('chat')).chat?.reason).toBe('not-allowed')
  })

  it('a chat told "not allowed" asks the service again at its next message once a minute has passed, not after ten', async () => {
    const test = setup()
    test.signIn()
    test.broker.access.mockResolvedValue({
      ok: true,
      value: { allowed: false, subscriptions: [] }
    } as never)
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_ALLOWED',
      nextFreeAt: null
    } as never)
    expect(await test.launch()).toBeNull()
    await test.service.status('chat')
    // access given on the page: the service now says allowed
    test.broker.access.mockResolvedValue({
      ok: true,
      value: { allowed: true, subscriptions: [] }
    } as never)
    // within the minute the answer is the one already known
    test.advance(20_000)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(45_000)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('frees a chat told "not allowed" by an answer about the person that is newer than the refusal, not by an older one', async () => {
    const test = setup()
    test.signIn()
    // an answer "allowed" is cached before the refusal (the person lost access a moment later)
    await test.service.status('chat')
    test.broker.lease.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_ALLOWED',
      nextFreeAt: null
    } as never)
    test.advance(1_000)
    expect(await test.launch()).toBeNull()
    // the cached answer is older than the refusal and says "allowed": it frees nothing
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(61_000)
    // a minute later the service is asked again and still says allowed: that answer is newer than the refusal
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
  })

  it('takes a new lease when the CRM says its lease was released', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValueOnce({
      ok: false,
      code: 'NOT_FOUND',
      nextFreeAt: null
    } as never)
    await test.service.agentOutdated('chat')
    expect(test.broker.lease).toHaveBeenCalledTimes(2)
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('uses the subscription the person picks, from the next reply', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    const status = await test.service.pick('chat', 'three')
    expect(status.chat).toMatchObject({
      subscription: { id: 'three', name: 'three' },
      appliesNextReply: true
    })
    expect(await test.launch()).toBe(token('three'))
  })

  it('releases every lease with the ended sign-in and drops the tokens', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.signOut()
    await test.service.signInEnded(test.credential)
    expect(test.broker.release).toHaveBeenCalledWith('lease-1', test.credential)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBeNull()
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('goes on with the owner’s other sign-in when one ends', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await test.service.signInEnded({ ...test.credential, id: 'sign-in-0' })
    expect(test.broker.release).not.toHaveBeenCalled()
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('asks the CRM before a message and moves to the free one it names', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.order({ action: 'switch', reason: 'off', stopNow: false })
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(test.broker.report).toHaveBeenCalledWith(
      'lease-1',
      expect.objectContaining({ calls: 0 })
    )
    // Inside the send: the host's own lane is busy, so nothing is asked of it from here.
    expect(test.host.releaseIdleAgent).not.toHaveBeenCalled()
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(await test.launch()).toBe(token('two'))
  })

  it('asks once for one message, and does not hold a message for a CRM that does not answer', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.broker.report.mockResolvedValue({
      ok: false,
      code: 'UNAVAILABLE',
      nextFreeAt: null
    } as never)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.advance(10_000)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect(test.broker.report).toHaveBeenCalledTimes(1)
    test.advance(31_000)
    expect(await test.service.agentOutdated('chat')).toBe(false)
    expect(test.broker.report).toHaveBeenCalledTimes(2)
  })

  it('asks while a reply runs, and not while the chat is idle', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await settle()
    expect(test.broker.report).not.toHaveBeenCalled()
    test.setReplying(true)
    await settle()
    expect(test.broker.report).toHaveBeenCalled()
    test.setReplying(false)
  })

  it('says a restart needs the browser, and never leases for a sign-in nobody has shown', async () => {
    const test = setup()
    test.restart()
    expect(await test.launch()).toBeNull()
    expect(test.broker.lease).not.toHaveBeenCalled()
    expect((await test.service.status('chat')).problem).toContain('restarted')
    test.signIn()
    expect(await test.launch()).toBe(token('one'))
  })

  it('never puts a token in what clients are told', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    expect(JSON.stringify(await test.service.status('chat'))).not.toContain('sk-ant')
  })
})
