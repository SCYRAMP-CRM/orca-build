import { describe, expect, it, vi } from 'vitest'
import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import { ClaudeChatSubscriptions, type ClaudeSubscriptionHost } from './claude-chat-subscriptions'

const TOKEN = 'sk-ant-oat01-MADEUP_list_000000000000000000'

function setup() {
  let now = 1_000_000
  const credential: ClaudeSubscriptionCredential = {
    id: 'sign-in-1',
    cookie: 'crm_token=MADEUP',
    crmUrl: 'http://127.0.0.1:1',
    serviceUrl: 'https://service.example.test',
    displayName: 'person'
  }
  let owner: { credential: ClaudeSubscriptionCredential | null; waiting: boolean } = {
    credential,
    waiting: false
  }
  const free = { value: true }
  const coverage = new Map<string, 'covered' | 'not-yours' | 'not-covered'>()
  const names = new Map<string, string>()
  const broker = {
    access: vi.fn(async () => ({
      ok: true as const,
      value: { allowed: true, subscriptions: [] }
    })),
    lease: vi.fn(async () =>
      free.value
        ? {
            ok: true as const,
            value: {
              leaseId: 'lease-1',
              subscription: { id: 'one', name: 'Team one' },
              token: TOKEN
            }
          }
        : { ok: false as const, code: 'NONE_FREE', nextFreeAt: now + 3_600_000 }
    ),
    switch: vi.fn(),
    report: vi.fn(),
    release: vi.fn(async () => ({ ok: true as const, value: true }))
  }
  const host = {
    coverage: vi.fn((id: string) => coverage.get(id) ?? 'covered'),
    isReplying: vi.fn(() => false),
    chatName: vi.fn((id: string) => names.get(id) ?? null),
    releaseIdleAgent: vi.fn(async () => {}),
    stopAgent: vi.fn(async () => {}),
    usageLimitCut: vi.fn(async () => null),
    continueReply: vi.fn(async () => {})
  } satisfies ClaudeSubscriptionHost
  const service = new ClaudeChatSubscriptions({
    owner: () => owner,
    broker: broker as unknown as ClaudeSubscriptionBrokerClient,
    forgetPass: vi.fn(),
    events: () => ({ keepOpen: vi.fn(), resume: vi.fn(), close: vi.fn() }),
    now: () => now,
    computer: () => 'pc',
    settleMs: 0
  })
  service.bindHost(host)
  return {
    service,
    broker,
    free,
    coverage,
    names,
    launch: (id: string) => service.tokenForLaunch(id, async () => 'yes'),
    advance: (ms: number) => (now += ms),
    setOwner: (next: typeof owner) => (owner = next),
    credential
  }
}

describe('the list of the person’s Claude chats for the Subscription page', () => {
  it('says why there is no list when the service cannot be asked, and lists no chat', async () => {
    const test = setup()
    await test.launch('chat')
    test.setOwner({ credential: null, waiting: false })
    expect(await test.service.chatList()).toEqual({ setup: 'not-signed-in', chats: [] })
    test.setOwner({ credential: null, waiting: true })
    expect((await test.service.chatList()).setup).toBe('after-restart')
    test.setOwner({ credential: { ...test.credential, serviceUrl: null }, waiting: false })
    expect(await test.service.chatList()).toEqual({ setup: 'not-set-up', chats: [] })
  })

  it('lists chats on a subscription, newest first, with their names, and never a token', async () => {
    const test = setup()
    test.names.set('old', 'Old chat')
    await test.launch('old')
    test.advance(1_000)
    test.names.set('new', 'New chat')
    await test.launch('new')
    const list = await test.service.chatList()
    expect(list.setup).toBe('ready')
    expect(list.chats.map((row) => row.name)).toEqual(['New chat', 'Old chat'])
    expect(list.chats[0]).toMatchObject({
      subscription: { id: 'one', name: 'Team one' },
      reason: null
    })
    expect(JSON.stringify(list)).not.toContain('MADEUP')
    expect(JSON.stringify(list)).not.toContain('sk-ant')
  })

  it('shows a chat on the own login with the reason and when a subscription is free', async () => {
    const test = setup()
    test.free.value = false
    await test.launch('chat')
    const row = (await test.service.chatList()).chats[0]
    expect(row).toMatchObject({ subscription: null, reason: 'none-free' })
    expect(row?.nextFreeAt).toBeGreaterThan(1_000_000)
  })

  it('leaves out chats started for someone else and chats that have not started', async () => {
    const test = setup()
    test.coverage.set('theirs', 'not-yours')
    test.coverage.set('wsl', 'not-covered')
    await test.launch('theirs')
    await test.launch('wsl')
    await test.service.status('opened-only')
    const chats = (await test.service.chatList()).chats
    expect(chats.map((row) => row.chatId)).toEqual(['wsl'])
    expect(chats[0]?.reason).toBe('not-covered')
  })

  it('reads what is held and asks the service nothing', async () => {
    const test = setup()
    await test.launch('chat')
    const asked = test.broker.access.mock.calls.length
    await test.service.chatList()
    expect(test.broker.access.mock.calls.length).toBe(asked)
  })

  it('asks the service again on a fresh status, and not otherwise within the minute', async () => {
    const test = setup()
    await test.service.status()
    await test.service.status()
    expect(test.broker.access).toHaveBeenCalledTimes(1)
    await test.service.status(undefined, true)
    expect(test.broker.access).toHaveBeenCalledTimes(2)
  })
})
