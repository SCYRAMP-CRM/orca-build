import { describe, expect, it, vi } from 'vitest'
import { ClaudeSubscriptionAccessWatch } from './claude-subscription-access-watch'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('finding out that access is back', () => {
  it('asks now and then while the connection is shut, and says so once the person may use subscriptions', async () => {
    let allowed = false
    const asked = vi.fn(async () => allowed)
    const back = vi.fn()
    const watch = new ClaudeSubscriptionAccessWatch({ allowed: asked, back, everyMs: 20 })
    watch.start()
    watch.start()
    await sleep(70)
    expect(back).not.toHaveBeenCalled()
    expect(asked.mock.calls.length).toBeGreaterThanOrEqual(2)
    allowed = true
    await sleep(50)
    expect(back).toHaveBeenCalledTimes(1)
    expect(watch.watching).toBe(false)
    const calls = asked.mock.calls.length
    await sleep(60)
    expect(asked.mock.calls.length).toBe(calls)
  })

  it('treats an unreadable answer as "not yet", and stops when told to', async () => {
    const back = vi.fn()
    const watch = new ClaudeSubscriptionAccessWatch({
      allowed: async () => {
        throw new Error('no answer')
      },
      back,
      everyMs: 15
    })
    watch.start()
    await sleep(60)
    watch.stop()
    expect(back).not.toHaveBeenCalled()
    expect(watch.watching).toBe(false)
  })
})
