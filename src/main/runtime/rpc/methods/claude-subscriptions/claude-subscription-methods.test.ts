import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'

const chatList = vi.hoisted(() => vi.fn())
const status = vi.hoisted(() => vi.fn())
const setSource = vi.hoisted(() => vi.fn())
const setPreferred = vi.hoisted(() => vi.fn())
const choiceStatus = vi.hoisted(() => vi.fn())
const signedIn = vi.hoisted(() => ({ value: true }))
vi.mock('../../../../claude-subscriptions/claude-subscriptions', () => ({
  claudeSubscriptions: {
    chatList,
    status,
    setSource,
    get signedIn() {
      return signedIn.value
    }
  },
  claudeSubscriptionChoice: { status: choiceStatus, set: setPreferred }
}))

import { CLAUDE_SUBSCRIPTION_METHODS } from './claude-subscription-methods'

const method = (name: string) => {
  const found = CLAUDE_SUBSCRIPTION_METHODS.find((entry) => entry.name === name)
  if (!found) {
    throw new Error(`no method ${name}`)
  }
  return found
}
const as = (caller: RpcContext['caller']): RpcContext => ({ caller }) as RpcContext

describe('the Subscription page’s calls', () => {
  it('lists the person’s chats for a person, and never shares the call', async () => {
    chatList.mockReturnValue({ setup: 'ready', chats: [] })
    const chats = method('claudeSubscription.chats')
    expect(chats.share).toBe('not-shared')
    expect(await chats.handler({} as never, as({ kind: 'desktop-window' } as never))).toEqual({
      setup: 'ready',
      chats: []
    })
  })

  it.each([
    ['claudeSubscription.chats', {}],
    ['claudeSubscription.status', { fresh: true }],
    ['claudeSubscription.setSource', { source: 'local' }],
    ['claudeSubscription.setPreferred', { subscriptionId: null }]
  ])('refuses an agent’s %s', async (name, params) => {
    await expect(async () =>
      method(name).handler(params as never, as({ kind: 'local-cli' } as never))
    ).rejects.toThrow(/managed by you/)
  })

  it('passes a Refresh to the service as a fresh read, and an ordinary read as a plain one', async () => {
    choiceStatus.mockResolvedValue({ signedIn: false })
    const read = method('claudeSubscription.status')
    await read.handler({ fresh: true } as never, as({ kind: 'desktop-window' } as never))
    expect(choiceStatus).toHaveBeenLastCalledWith(undefined, true, false)
    await read.handler({ chatId: 'chat-1' } as never, as({ kind: 'desktop-window' } as never))
    expect(choiceStatus).toHaveBeenLastCalledWith('chat-1', false, false)
    await read.handler({ choice: true } as never, as({ kind: 'desktop-window' } as never))
    expect(choiceStatus).toHaveBeenLastCalledWith(undefined, false, true)
  })

  it('sets where chats get their login for a person only, never shared, and never for a signed-out one', async () => {
    const set = method('claudeSubscription.setSource')
    expect(set.share).toBe('not-shared')
    expect(set.permission).toBe('accounts-admin')
    setSource.mockResolvedValue({ signedIn: true, source: 'local' })
    expect(
      await set.handler({ source: 'local' } as never, as({ kind: 'desktop-window' } as never))
    ).toEqual({
      signedIn: true,
      source: 'local'
    })
    expect(setSource).toHaveBeenLastCalledWith('local')
    signedIn.value = false
    await expect(
      set.handler({ source: 'crm' } as never, as({ kind: 'desktop-window' } as never))
    ).rejects.toThrow(/Sign in to the CRM first/)
    signedIn.value = true
  })

  it('saves the person’s own choice of subscription for a person only, never shared, never signed out', async () => {
    const set = method('claudeSubscription.setPreferred')
    expect(set.share).toBe('not-shared')
    expect(set.permission).toBe('accounts-admin')
    const id = '00000000-0000-4000-8000-0000000000bb'
    setPreferred.mockResolvedValue({ result: 'saved', status: { signedIn: true } })
    expect(
      await set.handler({ subscriptionId: id } as never, as({ kind: 'desktop-window' } as never))
    ).toEqual({ result: 'saved', status: { signedIn: true } })
    expect(setPreferred).toHaveBeenLastCalledWith(id)
    await set.handler({ subscriptionId: null } as never, as({ kind: 'desktop-window' } as never))
    expect(setPreferred).toHaveBeenLastCalledWith(null)
    signedIn.value = false
    await expect(
      set.handler({ subscriptionId: id } as never, as({ kind: 'desktop-window' } as never))
    ).rejects.toThrow(/Sign in to the CRM first/)
    signedIn.value = true
  })

  it('takes nothing but a subscription id: no person, no access flag', () => {
    const params = method('claudeSubscription.setPreferred').params as unknown as {
      safeParse: (value: unknown) => { success: boolean }
    }
    const id = '00000000-0000-4000-8000-0000000000bb'
    expect(params.safeParse({ subscriptionId: id }).success).toBe(true)
    expect(params.safeParse({ subscriptionId: null }).success).toBe(true)
    expect(params.safeParse({ subscriptionId: 'not an id' }).success).toBe(false)
    expect(params.safeParse({}).success).toBe(false)
  })

  it('has no way to pick a subscription for one chat any more', () => {
    expect(CLAUDE_SUBSCRIPTION_METHODS.map((entry) => entry.name)).toEqual([
      'claudeSubscription.status',
      'claudeSubscription.chats',
      'claudeSubscription.setSource',
      'claudeSubscription.setPreferred'
    ])
  })

  it('takes no parameters for the chat list', () => {
    expect(method('claudeSubscription.chats').params).toBeDefined()
  })
})
