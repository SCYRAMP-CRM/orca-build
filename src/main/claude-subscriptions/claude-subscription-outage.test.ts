// A made-up CRM and subscription service on this computer: what the chats do while the service cannot be had, and when it is back.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { createServer as createTlsServer } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClaudeChatSubscriptions, type ClaudeSubscriptionHost } from './claude-chat-subscriptions'
import {
  ClaudeSubscriptionBrokerClient,
  type ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import { VoiceClaudeLease } from './voice-claude-lease'
import { claudeSubscriptionCauseSentence } from './claude-subscription-cause'
import { AgentSessionAcquisitionRefusal } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter-errors'
import { providerStartupFailureFact } from '../native-chat/agent-session-wire/startup/structured-agent-session-failure-text'

const TOKEN = 'sk-ant-oat01-MADEUP_one_000000000000000000'
const PASS = 'made-up-pass-0000000000000000'
const HOUR = 60 * 60_000

let mode: 'up' | 'slow' | 'refuses' | 'blockpage' = 'up'
const asked: string[] = []

function answer(request: IncomingMessage, response: ServerResponse): void {
  asked.push(`${request.method} ${request.url}`)
  const send = (status: number, body: unknown): void => {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  }
  request.resume()
  if (request.url?.endsWith('/claude-pool/pass')) {
    send(200, { pass: PASS, expiresIn: 86_400 })
  } else if (mode === 'slow') {
    // Never answers: the caller's own limit ends it.
  } else if (mode === 'blockpage') {
    response.writeHead(403, { 'content-type': 'text/html' })
    response.end('<html>Web Page Blocked</html>')
  } else if (mode === 'refuses') {
    send(403, { code: 'NOT_ALLOWED' })
  } else if (request.url?.endsWith('/me')) {
    send(200, { allowed: true, preferred: null, subscriptions: [] })
  } else if (request.url?.endsWith('/usage')) {
    send(200, { action: 'continue' })
  } else {
    send(200, { leaseId: 'lease-1', subscription: { id: 'one', name: 'one' }, token: TOKEN })
  }
}

const listen = (server: Server): Promise<number> =>
  new Promise((done) =>
    server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port))
  )
const shut = (server: Server): Promise<void> =>
  new Promise((done) => {
    server.closeAllConnections()
    server.close(() => done())
  })

let crm: Server
let service: Server
let untrusted: Server
let crmUrl = ''
let serviceUrl = ''
let untrustedUrl = ''
let certDir = ''

beforeAll(async () => {
  certDir = mkdtempSync(join(tmpdir(), 'made-up-cert-'))
  execFileSync(
    'openssl',
    'req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 -keyout key.pem -out cert.pem'.split(
      ' '
    ),
    { cwd: certDir, stdio: 'ignore' }
  )
  untrusted = createTlsServer(
    {
      key: readFileSync(join(certDir, 'key.pem')),
      cert: readFileSync(join(certDir, 'cert.pem'))
    },
    answer
  ) as unknown as Server
  untrustedUrl = `https://127.0.0.1:${await listen(untrusted)}`
  crm = createServer(answer)
  crmUrl = `http://127.0.0.1:${await listen(crm)}`
})

afterAll(async () => {
  await Promise.all([shut(crm), shut(untrusted)])
  rmSync(certDir, { recursive: true, force: true })
})

beforeEach(async () => {
  mode = 'up'
  asked.length = 0
  service = createServer(answer)
  serviceUrl = `http://127.0.0.1:${await listen(service)}`
})

const stops: ClaudeChatSubscriptions[] = []

afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const each of stops.splice(0)) {
    await each.signInEnded(person('a'))
  }
  if (service.listening) {
    await shut(service)
  }
})

function person(name: string): ClaudeSubscriptionCredential {
  return {
    id: `sign-in-${name}`,
    cookie: 'crm_token=MADEUP',
    crmUrl,
    serviceUrl,
    displayName: name,
    userId: name
  }
}

function setup() {
  let now = 1_000_000
  let owner: { credential: ClaudeSubscriptionCredential | null; waiting: boolean } = {
    credential: person('a'),
    waiting: false
  }
  const passes = new ClaudeSubscriptionPasses({ fetch: (i, n) => fetch(i, n), now: () => now })
  const credential = () => owner.credential
  const broker = new ClaudeSubscriptionBrokerClient({
    fetch: (i, n) => fetch(i, n),
    credential,
    passes,
    now: () => now
  })
  const host = {
    coverage: () => 'covered' as const,
    isReplying: () => false,
    releaseIdleAgent: async () => {},
    stopAgent: async () => {},
    usageLimitCut: async () => null,
    continueReply: async () => {},
    pendingSends: vi.fn(async () => ['message-1']),
    resend: vi.fn(async (_sessionId: string, _ids: string[]) => ['message-2'])
  } satisfies ClaudeSubscriptionHost
  const chats = new ClaudeChatSubscriptions({
    owner: () => ({ ...owner, setUp: true }),
    broker,
    forgetPass: (id) => passes.drop(id),
    resumePass: (id) => passes.resume(id),
    events: () => ({ keepOpen: () => {}, resume: () => {}, close: () => {} }),
    now: () => now,
    computer: () => 'pc',
    signInWaitMs: 400,
    signInLookMs: 10,
    probeFirstMs: 20,
    probeMaxMs: 40
  })
  chats.bindHost(host)
  stops.push(chats)
  return {
    chats,
    host,
    passes,
    launch: (id = 'chat') => chats.tokenForLaunch(id, async () => 'yes'),
    advance: (ms: number) => (now += ms),
    owner: (next: typeof owner) => {
      owner = next
    }
  }
}

describe('a subscription service that cannot be had', () => {
  it('lets the same chat start again on what it holds, for one idle hour and no longer', async () => {
    const test = setup()
    expect(await test.launch()).toBe(TOKEN)
    await shut(service)
    test.advance(HOUR - 1000)
    expect(await test.launch()).toBe(TOKEN)
    test.advance(2000)
    expect(await test.launch()).toBeNull()
    expect(await test.chats.noLoginCause('chat')).toBe('subscriptionUnreachable')
  })

  it('never lends a held hand-out to another chat', async () => {
    const test = setup()
    await test.launch()
    await shut(service)
    expect(await test.launch('another')).toBeNull()
    expect(await test.chats.noLoginCause('another')).toBe('subscriptionUnreachable')
  })

  it('never uses it for another person, after a sign-out, or after the service said no', async () => {
    const other = setup()
    await other.launch()
    await shut(service)
    other.owner({ credential: person('b'), waiting: false })
    expect(await other.launch()).toBeNull()

    service = createServer(answer)
    serviceUrl = `http://127.0.0.1:${await listen(service)}`
    const out = setup()
    await out.launch()
    out.owner({ credential: null, waiting: false })
    await out.chats.signInEnded(person('a'))
    expect(await out.launch()).toBeNull()
    expect(await out.chats.noLoginCause('chat')).toBe('subscriptionSignedOut')

    const refused = setup()
    await refused.launch()
    mode = 'refuses'
    expect(await refused.launch()).toBeNull()
    await shut(service)
    expect(await refused.launch()).toBeNull()
  })

  // Real servers: the silent one is left unanswered until the client's own limit ends each request.
  it('tells a wrong certificate and a block page from a silent service', async () => {
    const certificate = setup()
    certificate.owner({ credential: { ...person('a'), serviceUrl: untrustedUrl }, waiting: false })
    expect(await certificate.launch()).toBeNull()
    expect(await certificate.chats.noLoginCause('chat')).toBe('subscriptionBlocked')

    const page = setup()
    mode = 'blockpage'
    expect(await page.launch()).toBeNull()
    expect(await page.chats.noLoginCause('chat')).toBe('subscriptionBlocked')

    const slow = setup()
    mode = 'slow'
    expect(await slow.launch()).toBeNull()
    expect(await slow.chats.noLoginCause('chat')).toBe('subscriptionUnreachable')
  }, 20_000)

  it('sends the waiting message again, once, when the service is back', async () => {
    const test = setup()
    mode = 'blockpage'
    await test.launch()
    await test.chats.noLoginCause('chat')
    asked.length = 0
    // It has looked for the service twice and found it still blocked: nothing was sent.
    await vi.waitFor(() => expect(asked.length).toBeGreaterThanOrEqual(2))
    expect(test.host.resend).not.toHaveBeenCalled()
    mode = 'up'
    await vi.waitFor(() => expect(test.host.resend.mock.calls).toEqual([['chat', ['message-1']]]))

    // The message sent again fails too: it stays where it is.
    mode = 'blockpage'
    test.host.pendingSends.mockResolvedValue(['message-2'])
    await test.launch()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await test.chats.noLoginCause('chat')
    // Nothing is waiting to be sent, so no look for the service is due: it is never sent again.
    expect(vi.getTimerCount()).toBe(0)
    expect(test.host.resend).toHaveBeenCalledTimes(1)
  })

  it('makes few requests while it waits', async () => {
    const test = setup()
    mode = 'blockpage'
    await test.launch()
    const timers = vi.spyOn(globalThis, 'setTimeout')
    // The recovery's own pauses: 20 then 40 ms here (30 s doubling to 5 min in the app).
    const pauses = () => timers.mock.calls.flatMap(([, ms]) => (ms === 20 || ms === 40 ? [ms] : []))
    await test.chats.noLoginCause('chat')
    asked.length = 0
    await vi.waitFor(() => expect(pauses().length).toBeGreaterThanOrEqual(4))
    expect(pauses().slice(0, 4)).toEqual([20, 40, 40, 40])
    // One request a pause.
    expect(asked.length).toBeLessThanOrEqual(pauses().length)
  })

  it('waits after a restart for the sign-in, and only so long', async () => {
    const test = setup()
    test.owner({ credential: null, waiting: true })
    setTimeout(() => test.owner({ credential: person('a'), waiting: false }), 60)
    expect(await test.launch()).toBe(TOKEN)

    const never = setup()
    never.owner({ credential: null, waiting: true })
    expect(await never.launch()).toBeNull()
    expect(await never.chats.noLoginCause('chat')).toBe('subscriptionSignedOut')
  })

  it('sends a message refused during a restart once, and never twice', async () => {
    const test = setup()
    // An automation's message: the wait runs out, and the sign-in comes just before the chat says why it failed.
    test.owner({ credential: null, waiting: true })
    expect(await test.launch()).toBeNull()
    test.owner({ credential: person('a'), waiting: false })
    expect(await test.chats.noLoginCause('chat')).toBe('subscriptionSignedOut')
    await vi.waitFor(() => expect(test.host.resend.mock.calls).toEqual([['chat', ['message-1']]]))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await test.chats.noLoginCause('chat')
    // Sent once already: nothing is due that could send it twice.
    expect(vi.getTimerCount()).toBe(0)
    expect(test.host.resend).toHaveBeenCalledTimes(1)
  })

  it('keeps a pass that is still valid while the CRM does not answer', async () => {
    const test = setup()
    await test.launch()
    test.advance(13 * HOUR)
    const crmDown = { ...person('a'), crmUrl: 'http://127.0.0.1:1' }
    expect(await test.passes.get(crmDown)).toBe(PASS)
    test.advance(12 * HOUR)
    expect(await test.passes.get(crmDown)).toBeNull()
  })

  it('gives a call the cause', async () => {
    const lease = new VoiceClaudeLease({
      credential: () => ({ ...person('a'), serviceUrl: untrustedUrl }),
      talkId: 'talk',
      computer: () => 'pc',
      onToken: () => {},
      onStop: () => {}
    })
    expect(await lease.start()).toMatchObject({
      ok: false,
      cause: 'subscriptionBlocked',
      message: expect.stringContaining('firewall')
    })
  })
})

describe('what the chat and a worker are told', () => {
  it.each([
    ['subscriptionUnreachable', "can't be reached"],
    ['subscriptionBlocked', 'firewall is blocking'],
    ['subscriptionSignedOut', 'You are signed out'],
    ['subscriptionLimit', 'limit is used up']
  ] as const)('says %s in plain words, not "not signed in"', (cause, words) => {
    const fact = providerStartupFailureFact(
      new AgentSessionAcquisitionRefusal(claudeSubscriptionCauseSentence(cause), cause)
    )
    expect(fact.kind).toBe(cause)
    expect(claudeSubscriptionCauseSentence(cause)).toContain(words)
  })
})
