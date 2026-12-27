// How Orca finds out that a person who lost the right to use subscriptions has it again. The service ends the open connection with
// `not_allowed` (and refuses a new one with 403) and Orca stops reconnecting, so something else must notice. Two things do: a lease
// that is taken (a chat that starts and is given a subscription: the manager calls `back`), and this slow check, which asks `GET /me`
// every two minutes while the connection is shut and the person has chats here. It costs one small call per two minutes, only
// during such a time, and nothing while the connection is open.

export const CLAUDE_SUBSCRIPTION_ACCESS_PROBE_MS = 2 * 60_000

export class ClaudeSubscriptionAccessWatch {
  private timer: ReturnType<typeof setInterval> | null = null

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
    this.timer = setInterval(
      () => void this.look(),
      this.deps.everyMs ?? CLAUDE_SUBSCRIPTION_ACCESS_PROBE_MS
    )
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }

  private async look(): Promise<void> {
    if (await this.deps.allowed().catch(() => false)) {
      this.stop()
      this.deps.back()
    }
  }
}
