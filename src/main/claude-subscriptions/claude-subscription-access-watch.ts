// How Orca finds out that a person who lost the right to use subscriptions has it again. The service ends the open connection with
// `not_allowed` (and refuses a new one with 403) and Orca stops reconnecting, so something else must notice. Two things do: a lease
// that is taken (a chat that starts and is given a subscription: the manager calls `back`), and this slow check, which asks `GET /me`
// every two minutes while the connection is shut and the person has chats here. It costs one small call per two minutes, only
// during such a time, and nothing while the connection is open.

export const CLAUDE_SUBSCRIPTION_ACCESS_PROBE_MS = 2 * 60_000

export class ClaudeSubscriptionAccessWatch {
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly deps: {
      /** Asks the service (`GET /me`); true when the person may use subscriptions now. */
      allowed: () => Promise<boolean>
      /** Access is back: open the connection again and let chats that waited ask at once. */
      back: () => void
      everyMs?: number
    }
  ) {}

  get watching(): boolean {
    return this.timer !== null
  }

  /** The connection was shut because the person has no right: look now and then. */
  start(): void {
    if (this.timer) {
      return
    }
    this.schedule(this.deps.everyMs ?? CLAUDE_SUBSCRIPTION_ACCESS_PROBE_MS)
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private schedule(delay: number): void {
    const timer = setTimeout(() => void this.look(timer, delay), delay)
    this.timer = timer
    timer.unref?.()
  }

  private async look(timer: ReturnType<typeof setTimeout>, delay: number): Promise<void> {
    const allowed = await this.deps.allowed().catch(() => null)
    // A response started before stopping or restarting this watch belongs to the old check.
    if (this.timer !== timer) {
      return
    }
    if (allowed) {
      this.stop()
      this.deps.back()
      return
    }
    const normalDelay = this.deps.everyMs ?? CLAUDE_SUBSCRIPTION_ACCESS_PROBE_MS
    this.schedule(allowed === null ? Math.min(delay * 2, normalDelay * 4) : normalDelay)
  }
}
