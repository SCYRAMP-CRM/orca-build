import { describe, expect, it } from 'vitest'
import { setup, settle } from './claude-chat-subscriptions.test-support'
import { claudeSubscriptionFrame } from './claude-subscription-frames'

// The fixture's clock starts at 1_000_000 ms.
const WEEK_RESET = 9_000_000
const HOURS_RESET = 5_000_000

const limits = (week: number | null, fiveHour: number | null) => ({
  kind: 'limits' as const,
  week: week === null ? null : { percent: week, resetsAt: WEEK_RESET },
  fiveHour: fiveHour === null ? null : { percent: fiveHour, resetsAt: HOURS_RESET }
})

async function use(test: ReturnType<typeof setup>, chatId = 'chat') {
  return (await test.service.status(chatId)).chatUse
}

describe('the chat’s use label', () => {
  it('shows what Claude’s answers said of the CRM subscription the chat runs on', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.service.observe('chat', limits(42, 7))
    expect(await use(test)).toEqual({
      login: 'crm',
      week: { percent: 42, resetsAt: WEEK_RESET },
      fiveHour: { percent: 7, resetsAt: HOURS_RESET }
    })

    // A later message that speaks of one window leaves the other as it was.
    test.service.observe('chat', limits(null, 9))
    expect((await use(test))?.week?.percent).toBe(42)
    expect((await use(test))?.fiveHour?.percent).toBe(9)
  })

  it('shows the computer’s own login where no subscription went into the chat', async () => {
    const test = setup()
    await test.launch()
    test.service.observe('chat', limits(64, 12))
    expect(await use(test)).toMatchObject({ login: 'local', week: { percent: 64 } })
    // Signing in moves the chat at its next message; until then it is still on the own login.
    test.signIn()
    test.setReplying(true)
    expect(await use(test)).toMatchObject({ login: 'local', week: { percent: 64 } })
  })

  it('keeps each own-login chat’s figures to itself', async () => {
    const test = setup()
    await test.launchFor('chat')
    await test.launchFor('other')
    test.service.observe('chat', limits(64, 12))
    expect(await use(test, 'other')).toEqual({ login: 'local', week: null, fiveHour: null })
  })

  it('follows a chat the CRM moves: the old figures until the reply ends, then the new ones', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.service.observe('chat', limits(96, 40))
    test.setReplying(true)
    test.order({ action: 'switch', reason: 'near_full', stopNow: false })
    await settle()
    expect((await use(test))?.week?.percent).toBe(96)

    // Between replies the chat holds the new subscription, of which nothing has been heard.
    test.setReplying(false)
    expect(await use(test)).toEqual({ login: 'crm', week: null, fiveHour: null })

    await test.launch()
    test.service.observe('chat', limits(3, 1))
    expect((await use(test))?.week?.percent).toBe(3)
  })

  it('follows a chat moved to the own login, with none of the subscription’s figures', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.service.observe('chat', limits(42, 7))
    await test.service.setSource('local')
    expect(await use(test)).toEqual({ login: 'local', week: null, fiveHour: null })
  })

  it('says which login to expect before the chat’s first reply, and never invents a figure', async () => {
    const test = setup()
    expect(await use(test)).toEqual({ login: 'local', week: null, fiveHour: null })
    test.signIn()
    expect(await use(test)).toEqual({ login: 'crm', week: null, fiveHour: null })
  })

  it('shows a full window that came with no percentage as 100%', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.setReplying(true)
    const frame = claudeSubscriptionFrame({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', rateLimitType: 'seven_day', resetsAt: 9_000 }
    })
    test.service.observe('chat', frame!)
    expect((await use(test))?.week).toEqual({ percent: 100, resetsAt: WEEK_RESET })
    expect((await use(test))?.fiveHour).toBeNull()
  })

  it('drops a figure whose window has reset', async () => {
    const test = setup()
    test.signIn()
    await test.launch()
    test.service.observe('chat', limits(42, 7))
    test.advance(HOURS_RESET)
    expect(await use(test)).toMatchObject({ week: { percent: 42 }, fiveHour: null })
  })

  it('adds nothing to a status asked for no chat', async () => {
    const test = setup()
    test.signIn()
    expect((await test.service.status()).chatUse).toBeUndefined()
  })
})
