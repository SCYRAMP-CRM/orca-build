import { vi } from 'vitest'
import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionCredential,
  ClaudeSubscriptionOrder
} from './claude-subscription-broker-client'
import type { ClaudeSubscriptionEvent } from './claude-subscription-events'
import { ClaudeChatSubscriptions, type ClaudeSubscriptionHost } from './claude-chat-subscriptions'
import type { ClaudeSubscriptionSourceStore } from './claude-subscription-source-store'

export const token = (name: string): string => `sk-ant-oat01-MADEUP_${name}_000000000000000000`

export function setup(
  options: {
    coverage?: 'covered' | 'not-yours' | 'not-covered'
    probeMs?: number
    sources?: ClaudeSubscriptionSourceStore
  } = {}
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
  const connection = {
    keepOpen: vi.fn<() => void>(),
    resume: vi.fn<() => void>(),
    close: vi.fn<() => void>()
  }
  let notAllowed: () => void = () => {}
  const forgetPass = vi.fn<(signInId: string) => void>()
  let owner: { credential: ClaudeSubscriptionCredential | null; waiting: boolean } = {
    credential: null,
    waiting: false
  }
  const replyingChats = new Set<string>()
  const free = ['one', 'two', 'three']
  let held = 'one'
  const leaseOf = (chatId: string): string => (chatId === 'chat' ? 'lease-1' : `lease-${chatId}`)
  const grant = (leaseId = 'lease-1') => ({
    ok: true as const,
    value: { leaseId, subscription: { id: held, name: held }, token: token(held) }
  })
  const none = () => ({ ok: false as const, code: 'NONE_FREE', nextFreeAt: now + 60_000 })
  const broker = {
    access: vi.fn(async () => ({
      ok: true as const,
      value: { allowed: true, preferred: null as string | null, subscriptions: [] }
    })),
    lease: vi.fn(async (input: { chatId: string }) => {
      if (free.length === 0) {
        return none()
      }
      held = free.includes(held) ? held : free[0]!
      return grant(leaseOf(input.chatId))
    }),
    switch: vi.fn(async (id: string, input: { reason: string }) => {
      if (input.reason === 'limit' || input.reason === 'off') {
        free.splice(free.indexOf(held), 1)
      }
      const next = free.find((name) => name !== held)
      if (!next) {
        return none()
      }
      held = next
      return grant(id)
    }),
    report: vi.fn(async () => ({
      ok: true as const,
      value: { action: 'continue' as const, reason: null, stopNow: false }
    })),
    release: vi.fn(async (_leaseId: string, _signedInAs?: unknown) => ({
      ok: true as const,
      value: true
    }))
  }
  const host = {
    coverage: vi.fn(() => options.coverage ?? 'covered'),
    isReplying: vi.fn((sessionId: string) => replyingChats.has(sessionId)),
    releaseIdleAgent: vi.fn(async (_sessionId: string) => {}),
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
    ...(options.sources ? { sources: options.sources } : {}),
    settleMs: 0,
    replyCheckMs: 5,
    // A restart's wait for the sign-in has its own tests (claude-subscription-outage.test.ts).
    signInWaitMs: 0,
    ...(options.probeMs ? { accessProbeMs: options.probeMs } : {})
  })
  service.bindHost(host)
  const launchFor = (sessionId: string) => service.tokenForLaunch(sessionId, async () => 'yes')
  const launch = () => launchFor('chat')
  return {
    service,
    broker,
    host,
    free,
    launch,
    launchFor,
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
    setReplying: (value: boolean, sessionId = 'chat') =>
      value ? replyingChats.add(sessionId) : replyingChats.delete(sessionId),
    advance: (ms: number) => (now += ms),
    signIn: () => {
      owner = { credential, waiting: false }
    },
    /** A different CRM person signs in on this computer. */
    setPerson: (name: string) => {
      owner = { credential: { ...credential, displayName: name }, waiting: false }
    },
    signOut: () => {
      owner = { credential: null, waiting: false }
    },
    restart: () => {
      owner = { credential: null, waiting: true }
    }
  }
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
