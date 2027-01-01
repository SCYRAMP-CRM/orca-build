// A restart with no page open: the saved sign-in is used once the CRM has said yes to it, and only then.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClaudeChatSubscriptions } from '../../../../../claude-subscriptions/claude-chat-subscriptions'
import { ClaudeSubscriptionBrokerClient } from '../../../../../claude-subscriptions/claude-subscription-broker-client'
import { ClaudeSubscriptionPasses } from '../../../../../claude-subscriptions/claude-subscription-pass'
import { createLocalEntry } from './local-entry'
import { createCrmClient } from './local-entry-crm'
import { BIND_HASH, OTHER, OWNER, entryPort, installEntryFixture } from './local-entry.test-support'

const TOKEN = 'sk-ant-oat01-MADEUP_restart_000000000000000000'

describe('a saved sign-in after a restart with no page open', () => {
  const fixture = installEntryFixture()
  const { build, serve, post, withEntry, confirmOwner } = fixture

  // The subscription service is only asked where this computer's settings name one.
  beforeEach(() => {
    const file = join(fixture.dir, 'crm-entry.json')
    const settings: Record<string, unknown> = JSON.parse(readFileSync(file, 'utf8'))
    writeFileSync(
      file,
      JSON.stringify({ ...settings, subscriptionServiceUrl: 'https://service.example.test' })
    )
  })

  const signIn = async () => {
    // A later sign-in ends later: that is what makes it the newer one.
    vi.setSystemTime(Date.now() + 1000)
    fixture.clock = Date.now()
    return post('/orca-crm/sign-in', {
      username: 'owner',
      password: OWNER.password,
      bindHash: BIND_HASH
    })
  }
  const savedSessions = (): Record<string, unknown>[] => {
    const file: { sessions: Record<string, unknown>[] } = JSON.parse(
      readFileSync(join(fixture.dir, 'local-entry', 'sessions.json'), 'utf8')
    )
    return file.sessions
  }
  const restart = async (): Promise<void> => {
    await new Promise<void>((resolve) => fixture.entryServer.close(() => resolve()))
    fixture.entry = build()
    fixture.entryServer = await serve(fixture.entry, fixture.port)
    fixture.port = entryPort(fixture.entryServer)
  }
  /** What the chats and workers on this server ask with: the real chat subscriptions on the real sign-in entry. */
  const chats = () => {
    const broker = new ClaudeSubscriptionBrokerClient({
      fetch: async () => new Response('{}'),
      credential: () => null,
      passes: new ClaudeSubscriptionPasses()
    })
    const lease = vi.spyOn(broker, 'lease').mockResolvedValue({
      ok: true,
      value: { leaseId: 'lease-1', subscription: { id: 'one', name: 'one' }, token: TOKEN }
    })
    const looked = vi.fn()
    const service = new ClaudeChatSubscriptions({
      owner: () => (looked(), fixture.entry.ownerCrmState()),
      broker,
      forgetPass: () => {},
      events: () => ({ keepOpen: () => {}, resume: () => {}, close: () => {} }),
      now: () => fixture.clock,
      computer: () => 'pc',
      signInWaitMs: 2000,
      signInLookMs: 10
    })
    service.bindHost({
      coverage: () => 'covered',
      isReplying: () => false,
      releaseIdleAgent: async () => {},
      stopAgent: async () => {},
      usageLimitCut: async () => null,
      continueReply: async () => {}
    })
    return { launch: (id: string) => service.tokenForLaunch(id, async () => 'yes'), lease, looked }
  }
  const nothingStarts = async (): Promise<void> => {
    const test = chats()
    expect((await fixture.entry.ownerCrmState()).credential).toBeNull()
    expect(await test.launch('worker')).toBeNull()
    expect(test.lease).not.toHaveBeenCalled()
  }

  it('starts waiting chats and workers by itself once the CRM has confirmed the sign-in', async () => {
    confirmOwner()
    await signIn()
    await restart()
    expect(await fixture.entry.ownerCrmState()).toMatchObject({ credential: null, waiting: true })
    const test = chats()
    const started = Promise.all([test.launch('chat'), test.launch('worker')])
    // Both starts have asked for the sign-in again and again, and neither has gone on without it.
    await vi.waitFor(() => expect(test.looked.mock.calls.length).toBeGreaterThan(8))
    expect(test.lease).not.toHaveBeenCalled()
    await fixture.entry.checkSessions()
    expect(await started).toEqual([TOKEN, TOKEN])
  })

  it('starts nothing when the CRM refuses the sign-in', async () => {
    confirmOwner()
    await signIn()
    // Signed out at the CRM, or the password changed, while this server was off.
    fixture.crm.live.clear()
    await restart()
    await fixture.entry.checkSessions()
    expect(await fixture.entry.ownerCrmState()).toMatchObject({ credential: null, waiting: false })
    await nothingStarts()
  })

  it('starts nothing while the CRM answers with an error or not at all', async () => {
    confirmOwner()
    await signIn()
    await restart()
    fixture.crm.state.down = true
    await fixture.entry.checkSessions()
    expect(await fixture.entry.ownerCrmState()).toMatchObject({ credential: null, waiting: true })
    await nothingStarts()
    fixture.crm.server.closeAllConnections()
    fixture.crm.server.close()
    await fixture.entry.checkSessions()
    await nothingStarts()
  })

  it('starts nothing with a sign-in that has run out', async () => {
    confirmOwner()
    await signIn()
    await restart()
    fixture.clock += 11 * 60_000
    await nothingStarts()
    await fixture.entry.checkSessions()
    expect(await fixture.entry.ownerCrmState()).toMatchObject({ credential: null, waiting: false })
  })

  it('never uses the sign-in of someone who is not the owner', async () => {
    confirmOwner()
    await signIn()
    await restart()
    // The CRM now says this credential is another person's.
    for (const token of fixture.crm.live.keys()) {
      fixture.crm.live.set(token, OTHER)
    }
    await fixture.entry.checkSessions()
    await nothingStarts()

    confirmOwner()
    fixture.crm.live.clear()
    await signIn()
    await restart()
    // The computer changed hands while this server was off.
    confirmOwner(OTHER)
    await nothingStarts()
    await fixture.entry.checkSessions()
    await nothingStarts()
  })

  it('ends it at a sign-out, and wakes no other saved sign-in until its browser is back', async () => {
    confirmOwner()
    const longGone = await signIn()
    const used = await signIn()
    await post('/orca-crm/sign-out', {}, withEntry(used))
    await restart()
    await fixture.entry.checkSessions()
    await nothingStarts()
    expect((await post('/orca-connect', {}, withEntry(used))).status).toBe(401)
    // The other browser comes back: it counts again, after the next restart too.
    expect((await post('/orca-connect', {}, withEntry(longGone))).status).toBe(200)
    // The visit marks the sign-in in a write no request waits for: a restart comes after it has landed.
    await vi.waitFor(() =>
      expect(savedSessions().filter((row) => row.restartUse === true)).toHaveLength(1)
    )
    await restart()
    await fixture.entry.checkSessions()
    expect((await fixture.entry.ownerCrmState()).credential).not.toBeNull()
  })

  it('wakes nothing after the CRM screens’ sign-out either', async () => {
    confirmOwner()
    await signIn()
    await signIn()
    const newest = (await fixture.entry.ownerCrmState()).credential?.id
    if (!newest) {
      throw new Error('no sign-in to end')
    }
    await fixture.entry.endCrmSession(newest)
    await restart()
    await fixture.entry.checkSessions()
    await nothingStarts()
  })

  it('takes the newest sign-in every time, and a browser’s own over it', async () => {
    confirmOwner()
    const older = await signIn()
    const olderId = (await fixture.entry.ownerCrmState()).credential?.id
    await signIn()
    const newerId = (await fixture.entry.ownerCrmState()).credential?.id
    expect(newerId).not.toBe(olderId)
    await restart()
    await fixture.entry.checkSessions()
    expect((await fixture.entry.ownerCrmState()).credential?.id).toBe(newerId)
    await fixture.entry.checkSessions()
    expect((await fixture.entry.ownerCrmState()).credential?.id).toBe(newerId)
    await post('/orca-connect', {}, withEntry(older))
    expect((await fixture.entry.ownerCrmState()).credential?.id).toBe(olderId)
  })

  it('leaves a sign-in saved by an older version waiting for its browser, and asks the CRM about the rest first', async () => {
    confirmOwner()
    const old = await signIn()
    await signIn()
    await restart()
    const file = join(fixture.dir, 'local-entry', 'sessions.json')
    const saved = { sessions: savedSessions() }
    delete saved.sessions[0]!.restartUse
    writeFileSync(file, JSON.stringify({ version: 1, ...saved }))
    const asked: string[] = []
    const entry = createLocalEntry({
      profile: fixture.dir,
      runtime: () => fixture.runtime,
      now: () => fixture.clock,
      sealer: fixture.sealer,
      crm: (url) => {
        const real = createCrmClient(url)
        return { ...real, verify: (cookie) => (asked.push(cookie), real.verify(cookie)) }
      }
    })
    await entry.checkSessions()
    expect(asked[0]).toContain('t-u-owner-2')
    expect((await entry.ownerCrmState()).credential?.cookie).toContain('t-u-owner-2')
    // With only the old one left, nothing is used until its browser shows it.
    await entry.endCrmSession((await entry.ownerCrmState()).credential!.id)
    expect((await entry.ownerCrmState()).credential).toBeNull()
    expect(old.cookie).toBeTruthy()
  })
})
