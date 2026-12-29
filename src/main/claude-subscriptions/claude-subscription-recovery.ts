// What happens after an outage: the service is looked for with growing pauses, only while a chat is waiting for it, and each
// waiting chat's undelivered message is sent again, once.

export const CLAUDE_SUBSCRIPTION_PROBE_FIRST_MS = 30_000
export const CLAUDE_SUBSCRIPTION_PROBE_MAX_MS = 5 * 60_000

export class ClaudeSubscriptionRecovery {
  private readonly waiting = new Map<string, string[]>()
  /** Messages sent again already: one that fails a second time stays where it is. */
  private readonly resent = new Set<string>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private pauseMs: number

  constructor(
    private readonly deps: {
      /** True when the service answers for the signed-in person now. */
      back: () => Promise<boolean>
      /** Sends the chat's undelivered messages again; answers with the new messages' ids. */
      resend: (sessionId: string, messageIds: string[]) => Promise<string[]>
      firstMs?: number
      maxMs?: number
    }
  ) {
    this.pauseMs = deps.firstMs ?? CLAUDE_SUBSCRIPTION_PROBE_FIRST_MS
  }

  get waitingChats(): number {
    return this.waiting.size
  }

  /** A chat failed for want of the service while these messages were on their way. */
  wait(sessionId: string, messageIds: string[]): void {
    const fresh = messageIds.filter((id) => !this.resent.has(id))
    if (fresh.length === 0) {
      return
    }
    this.waiting.set(sessionId, fresh)
    this.arm()
  }

  /** The chat got a subscription by itself (the person sent again), or must not be retried. */
  forget(sessionId: string): void {
    this.waiting.delete(sessionId)
    if (this.waiting.size === 0) {
      this.disarm()
    }
  }

  stop(): void {
    this.waiting.clear()
    this.disarm()
  }

  private arm(): void {
    if (this.timer) {
      return
    }
    this.timer = setTimeout(() => void this.look(), this.pauseMs)
    this.timer.unref?.()
  }

  private disarm(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.pauseMs = this.deps.firstMs ?? CLAUDE_SUBSCRIPTION_PROBE_FIRST_MS
  }

  private async look(): Promise<void> {
    const back = await this.deps.back().catch(() => false)
    this.timer = null
    if (!back) {
      this.pauseMs = Math.min(this.pauseMs * 2, this.deps.maxMs ?? CLAUDE_SUBSCRIPTION_PROBE_MAX_MS)
      if (this.waiting.size > 0) {
        this.arm()
      }
      return
    }
    const due = [...this.waiting]
    this.waiting.clear()
    this.disarm()
    for (const [sessionId, ids] of due) {
      ids.forEach((id) => this.resent.add(id))
      const sent = await this.deps.resend(sessionId, ids).catch(() => [])
      sent.forEach((id) => this.resent.add(id))
    }
  }
}
