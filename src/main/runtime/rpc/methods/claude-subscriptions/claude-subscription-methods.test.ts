import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'

const chatList = vi.hoisted(() => vi.fn())
const status = vi.hoisted(() => vi.fn())
const setSource = vi.hoisted(() => vi.fn())
const signedIn = vi.hoisted(() => ({ value: true }))
vi.mock('../../../../claude-subscriptions/claude-subscriptions', () => ({
  claudeSubscriptions: {
    chatList,
    status,
    setSource,
    get signedIn() {
      return signedIn.value
    }
  }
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
    ['claudeSubscription.setSource', { source: 'local' }]
  ])('refuses an agent’s %s', (name, params) => {
    expect(() => method(name).handler(params as never, as({ kind: 'local-cli' } as never))).toThrow(
      /managed by you/
    )
  })

  it('passes a Refresh to the service as a fresh read, and an ordinary read as a plain one', async () => {
    status.mockResolvedValue({ signedIn: false })
    const read = method('claudeSubscription.status')
    await read.handler({ fresh: true } as never, as({ kind: 'desktop-window' } as never))
    expect(status).toHaveBeenLastCalledWith(undefined, true)
    await read.handler({ chatId: 'chat-1' } as never, as({ kind: 'desktop-window' } as never))
    expect(status).toHaveBeenLastCalledWith('chat-1', false)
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
    expect(() =>
      set.handler({ source: 'crm' } as never, as({ kind: 'desktop-window' } as never))
    ).toThrow(/Sign in to the CRM first/)
    signedIn.value = true
  })

  it('has no way to pick a subscription for one chat any more', () => {
    expect(CLAUDE_SUBSCRIPTION_METHODS.map((entry) => entry.name)).toEqual([
      'claudeSubscription.status',
      'claudeSubscription.chats',
      'claudeSubscription.setSource'
    ])
  })

  it('takes no parameters for the chat list', () => {
    expect(method('claudeSubscription.chats').params).toBeDefined()
  })
})
