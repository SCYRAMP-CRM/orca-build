import { describe, expect, it } from 'vitest'
import { setup, settle, token } from './claude-chat-subscriptions.test-support'

describe('the CRM’s preferred subscription changed (reason: preferred, and any reason this version does not know)', () => {
  it('moves the chat before its next reply, sends the reason on, and never cuts a reply', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'preferred', stopNow: false })
    await settle()
    expect(test.broker.switch.mock.calls.map(([, input]) => input.reason)).toEqual(['preferred'])
    expect(test.host.stopAgent).not.toHaveBeenCalled()
    expect(test.host.continueReply).not.toHaveBeenCalled()
    expect(test.host.releaseIdleAgent).not.toHaveBeenCalled()
    test.setReplying(false)
    expect(await test.service.agentOutdated('chat')).toBe(true)
    expect(await test.launch()).toBe(token('two'))
  })

  it('stays on the current subscription, with no reason shown, when the move fails', async () => {
    const test = setup()
    test.signIn()
    test.free.splice(1)
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'preferred', stopNow: false })
    await settle()
    expect(test.broker.switch).toHaveBeenCalledTimes(1)
    expect(test.broker.release).not.toHaveBeenCalled()
    test.setReplying(false)
    expect((await test.service.status('chat')).chat).toMatchObject({
      subscription: { id: 'one', name: 'one' },
      appliesNextReply: false
    })
    expect(await test.service.agentOutdated('chat')).toBe(false)
  })

  it('treats a reason it does not know as a wish when it is not told to stop at once', async () => {
    const test = setup()
    test.signIn()
    test.free.splice(1)
    await test.launch()
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'something_new', stopNow: false })
    await settle()
    expect(test.broker.release).not.toHaveBeenCalled()
    test.setReplying(false)
    expect((await test.service.status('chat')).chat?.subscription).toEqual({
      id: 'one',
      name: 'one'
    })
  })

  it('still takes a chat off a subscription that is turned off, or on an order to stop now', async () => {
    const off = setup()
    off.signIn()
    off.free.splice(1)
    await off.launch()
    off.setReplying(true)
    off.order({ action: 'switch', reason: 'off', stopNow: false })
    await settle()
    expect(off.broker.release).toHaveBeenCalled()
    const unknown = setup()
    unknown.signIn()
    unknown.free.splice(1)
    await unknown.launch()
    unknown.setReplying(true)
    unknown.order({ action: 'switch', reason: 'something_new', stopNow: true })
    await settle()
    expect(unknown.host.stopAgent).toHaveBeenCalledTimes(1)
  })
})
