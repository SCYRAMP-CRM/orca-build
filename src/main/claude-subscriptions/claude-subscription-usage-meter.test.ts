import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLAUDE_SUBSCRIPTION_REPORT_MS,
  ClaudeSubscriptionUsageMeter
} from './claude-subscription-usage-meter'

afterEach(() => {
  vi.useRealTimers()
})

describe('subscription usage reports', () => {
  it('sends changes at most every five minutes, and at once when nearly full', () => {
    vi.useFakeTimers()
    const send = vi.fn()
    const meter = new ClaudeSubscriptionUsageMeter(send, () => Date.now())
    meter.report()
    expect(send).not.toHaveBeenCalled()

    meter.countCall()
    meter.report()
    meter.countCall()
    meter.countCall()
    meter.report()
    expect(send).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(CLAUDE_SUBSCRIPTION_REPORT_MS)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[1]![0].calls).toBe(2)

    meter.noteWindows({ fiveHour: { percent: 96, resetsAt: 9 }, week: null })
    meter.report()
    expect(send).toHaveBeenCalledTimes(3)
    vi.advanceTimersByTime(CLAUDE_SUBSCRIPTION_REPORT_MS * 2)
    expect(send).toHaveBeenCalledTimes(3)
  })
})
