import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { setup, token } from './claude-chat-subscriptions.test-support'
import {
  CLAUDE_SUBSCRIPTION_SOURCE_FILE,
  fileClaudeSubscriptionSourceStore
} from './claude-subscription-source-store'

describe('Claude chats use this computer’s own login (Local) or the CRM’s subscriptions (CRM)', () => {
  it('is CRM until the person chooses: today’s behaviour', async () => {
    const test = setup()
    test.signIn()
    expect(await test.service.source).toBe('crm')
    expect((await test.service.status('chat')).source).toBe('crm')
    expect(await test.launch()).toBe(token('one'))
  })

  it('Local gives every lease back and moves open chats, workers too, from their next reply', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await test.launchFor('worker')
    const status = await test.service.setSource('local')
    expect(status.source).toBe('local')
    expect(test.broker.release.mock.calls.map(([id]) => id).sort()).toEqual([
      'lease-1',
      'lease-worker'
    ])
    // Idle agents that held a subscription are stopped so the next message starts a new one.
    expect(test.host.releaseIdleAgent.mock.calls.map(([id]) => id).sort()).toEqual([
      'chat',
      'worker'
    ])
    expect(test.connection.close).toHaveBeenCalled()
    expect((await test.service.status('chat')).chat).toMatchObject({
      subscription: null,
      reason: 'chose-local',
      appliesNextReply: true
    })
    for (const id of ['chat', 'worker']) {
      expect(await test.service.agentOutdated(id)).toBe(true)
      expect(await test.launchFor(id)).toBeNull()
      expect(await test.service.agentOutdated(id)).toBe(false)
      expect(test.service.runsOnSubscription(id)).toBe(false)
    }
  })

  it('never cuts a reply that is running: that chat is replaced after the reply', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await test.launchFor('worker')
    test.setReplying(true, 'worker')
    await test.service.setSource('local')
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(test.host.continueReply).not.toHaveBeenCalled()
    expect(test.host.releaseIdleAgent.mock.calls.map(([id]) => id)).toEqual(['chat'])
    // The reply goes on; the next message after it starts on the own login.
    test.setReplying(false, 'worker')
    expect(await test.service.agentOutdated('worker')).toBe(true)
    expect(await test.launchFor('worker')).toBeNull()
  })

  it('asks the service for nothing while on Local, for old chats and new ones', async () => {
    const test = setup()
    test.signIn()
    await test.service.setSource('local')
    expect(await test.launchFor('new-chat')).toBeNull()
    expect(await test.service.agentOutdated('new-chat')).toBe(false)
    await test.service.status('new-chat')
    expect(test.broker.lease).not.toHaveBeenCalled()
    expect(test.broker.switch).not.toHaveBeenCalled()
    expect(test.connection.resume).not.toHaveBeenCalled()
    expect((await test.service.status('new-chat')).chat?.reason).toBe('chose-local')
  })

  it('CRM again lets chats take a subscription from their next reply', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await test.service.setSource('local')
    await test.launch()
    expect(await test.service.agentOutdated('chat')).toBe(false)
    test.setReplying(true)
    await test.service.setSource('crm')
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    test.setReplying(false)
    expect((await test.service.status('chat')).chat?.reason).toBeNull()
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('one'))
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('on CRM with the service down or nothing free, a chat keeps today’s fallback and says why', async () => {
    const test = setup()
    test.signIn()
    await test.service.setSource('local')
    await test.service.setSource('crm')
    test.free.splice(0)
    expect(await test.launch()).toBeNull()
    expect((await test.service.status('chat')).chat).toMatchObject({
      subscription: null,
      reason: 'none-free'
    })
    expect((await test.service.chatList()).chats[0]).toMatchObject({
      chatId: 'chat',
      reason: 'none-free'
    })
  })

  it('leaves a chat started for someone else with its own reason', async () => {
    const test = setup({ coverage: 'not-yours' })
    test.signIn()
    await test.launch()
    await test.service.setSource('local')
    expect((await test.service.status('chat')).chat?.reason).toBe('not-yours')
    expect((await test.service.chatList()).chats).toEqual([])
  })

  it('lists chats on the own login with the reason that it was chosen', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    await test.service.setSource('local')
    expect((await test.service.chatList()).chats).toMatchObject([
      { chatId: 'chat', subscription: null, reason: 'chose-local' }
    ])
  })

  it('changes nothing while no CRM sign-in is held', async () => {
    const test = setup()
    const status = await test.service.setSource('local')
    expect(status.signedIn).toBe(false)
    test.signIn()
    expect(await test.service.source).toBe('crm')
  })

  it('keeps the choice for the person, across a restart, and not for someone else', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'orca-source-'))
    try {
      const first = setup({ sources: fileClaudeSubscriptionSourceStore(() => folder) })
      first.signIn()
      await first.service.setSource('local')
      const written = readFileSync(join(folder, CLAUDE_SUBSCRIPTION_SOURCE_FILE), 'utf8')
      expect(written).not.toMatch(/sk-ant|crm_token|MADEUP|cookie/)
      // A new server process reads the same file, once the same person is signed in.
      const second = setup({ sources: fileClaudeSubscriptionSourceStore(() => folder) })
      second.restart()
      expect(await second.service.source).toBe('crm')
      second.signIn()
      expect(await second.service.source).toBe('local')
      expect(await second.launch()).toBeNull()
      expect(second.broker.lease).not.toHaveBeenCalled()
      // Another person signing in does not inherit it.
      second.setPerson('someone-else')
      expect(await second.service.source).toBe('crm')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
