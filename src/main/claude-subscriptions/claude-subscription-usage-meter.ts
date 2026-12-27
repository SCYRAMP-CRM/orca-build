// What one chat has used since its last report, and when the next report is due: when something
// changed, at most every five minutes, and at once when a window first reaches the near-full mark.
// A check with no new use is sent before each message and, while a reply runs, every few minutes.

import type { ClaudeSubscriptionUsageReport } from './claude-subscription-broker-client'

export const CLAUDE_SUBSCRIPTION_REPORT_MS = 5 * 60_000
const NEAR_FULL_PERCENT = 95

type Window = { percent: number; resetsAt: number | null }

export class ClaudeSubscriptionUsageMeter {
  private calls = 0
  private fiveHour: Window | null = null
  private week: Window | null = null
  private changed = false
  private nearFullUnreported = false
  private sentAt: number | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly send: (report: ClaudeSubscriptionUsageReport) => void,
    private readonly now: () => number
  ) {}

  countCall(): void {
    this.calls += 1
    this.changed = true
  }

  noteWindows(windows: { fiveHour: Window | null; week: Window | null }): void {
    const reached = (next: Window | null, last: Window | null): boolean =>
      (next?.percent ?? 0) >= NEAR_FULL_PERCENT && (last?.percent ?? 0) < NEAR_FULL_PERCENT
    this.nearFullUnreported ||=
      reached(windows.fiveHour, this.fiveHour) || reached(windows.week, this.week)
    this.fiveHour = windows.fiveHour ?? this.fiveHour
    this.week = windows.week ?? this.week
    this.changed = true
  }

  /** Send now if a report is due, else when it will be. */
  report(): void {
    if (!this.changed) {
      return
    }
    const wait =
      this.sentAt === null || this.nearFullUnreported
        ? 0
        : this.sentAt + CLAUDE_SUBSCRIPTION_REPORT_MS - this.now()
    if (wait > 0) {
      this.timer ??= setTimeout(() => {
        this.timer = null
        this.report()
      }, wait)
      this.timer.unref?.()
      return
    }
    this.clearTimer()
    const report: ClaudeSubscriptionUsageReport = {
      calls: this.calls,
      fiveHourPercent: this.fiveHour?.percent ?? null,
      weekPercent: this.week?.percent ?? null,
      fiveHourResetsAt: this.fiveHour?.resetsAt ?? null,
      weekResetsAt: this.week?.resetsAt ?? null
    }
    this.calls = 0
    this.changed = false
    this.nearFullUnreported = false
    this.sentAt = this.now()
    this.send(report)
  }

  /** The plain check before a message: no new calls, and what is known of the windows. */
  plainReport(): ClaudeSubscriptionUsageReport {
    return {
      calls: 0,
      fiveHourPercent: this.fiveHour?.percent ?? null,
      weekPercent: this.week?.percent ?? null,
      fiveHourResetsAt: this.fiveHour?.resetsAt ?? null,
      weekResetsAt: this.week?.resetsAt ?? null
    }
  }

  /** Send what there is now, due or not: the check made while a reply is running. */
  flush(): void {
    this.changed = true
    this.sentAt = null
    this.report()
  }

  /** Forget everything: the chat moved to another subscription. */
  reset(): void {
    this.clearTimer()
    this.calls = 0
    this.fiveHour = null
    this.week = null
    this.changed = false
    this.nearFullUnreported = false
    this.sentAt = null
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
