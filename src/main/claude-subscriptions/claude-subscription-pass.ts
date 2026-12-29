// The pass the subscription service accepts instead of the CRM session (GET /v1/org/claude-pool/pass on the CRM). The CRM gives it
// to the owner's CRM sign-in (this server's copy of it, in memory) and it lasts up to 24 hours. It is kept here, in memory only, for one sign-in at a time: nothing is written to
// disk, logged or shown, and the CRM session itself is never sent to the service.

import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'
import {
  claudeSubscriptionReplyBlocked,
  claudeSubscriptionRequestBlocked
} from './claude-subscription-cause'

export const CLAUDE_SUBSCRIPTION_PASS_TIMEOUT_MS = 4_000
/** After the CRM gave no pass (not signed in, not set up, no answer) it is not asked again for this long, and twice as long
 *  after each further failure, up to the longest pause. A new pass is asked for once half of the old one's life is gone, and the
 *  old one is used until it ends while the CRM does not answer: a short outage is not noticed. */
const NO_PASS_PAUSE_MS = 30_000
const NO_PASS_PAUSE_MAX_MS = 5 * 60_000
/** After the service refused a pass twice, nobody is asked again for this long: it is not allowed, and no loop. */
export const CLAUDE_SUBSCRIPTION_PASS_REFUSED_MS = 10 * 60_000
const PASS_SHAPE = /^[A-Za-z0-9._~+/=-]{20,4096}$/

type Held = { value: string; expiresAt: number; refreshAt: number }

export class ClaudeSubscriptionPasses {
  private readonly held = new Map<string, Held>()
  private readonly asking = new Map<string, Promise<string | null>>()
  private readonly refusedUntil = new Map<string, number>()
  private readonly pausedUntil = new Map<string, number>()
  /** Sign-ins the CRM answered 401 to when a pass was asked for: its session has ended (a password change, a disabled person). */
  private readonly sessionEndedAt = new Map<string, number>()
  private readonly failures = new Map<string, number>()
  private readonly blockedSignIns = new Set<string>()

  constructor(
    private readonly deps: { fetch: typeof fetch; now: () => number } = {
      fetch: (input, init) => fetch(input, init),
      now: Date.now
    }
  ) {}

  /** A pass for this sign-in, or null when none can be had now (no answer, refused, or refused lately by the service). */
  async get(credential: ClaudeSubscriptionCredential, fresh = false): Promise<string | null> {
    if (this.refused(credential.id)) {
      return null
    }
    const held = this.held.get(credential.id)
    if ((this.pausedUntil.get(credential.id) ?? 0) > this.deps.now()) {
      return this.stillValid(credential.id, fresh)
    }
    if (!fresh && held && held.refreshAt > this.deps.now()) {
      return held.value
    }
    let asking = this.asking.get(credential.id)
    if (!asking) {
      asking = this.ask(credential).finally(() => this.asking.delete(credential.id))
      this.asking.set(credential.id, asking)
    }
    return (await asking) ?? this.stillValid(credential.id, fresh)
  }

  /** The held pass while it has not ended; never after the service or the CRM said no (both drop it). */
  private stillValid(id: string, fresh: boolean): string | null {
    const held = this.held.get(id)
    return !fresh && held && held.expiresAt > this.deps.now() ? held.value : null
  }

  /** Whether the last try for a pass was stopped by the network's own certificate or block page. */
  blocked(id: string): boolean {
    return this.blockedSignIns.has(id)
  }

  /** Ask again at the next call, without waiting out the pause (the look for the service after an outage). */
  resume(id: string): void {
    this.pausedUntil.delete(id)
  }

  private pause(id: string): void {
    const failed = this.failures.get(id) ?? 0
    this.failures.set(id, failed + 1)
    this.pausedUntil.set(
      id,
      this.deps.now() + Math.min(NO_PASS_PAUSE_MS * 2 ** failed, NO_PASS_PAUSE_MAX_MS)
    )
  }

  /** Whether the service refused this sign-in's pass lately (twice running): it is not allowed, and is not asked again yet. */
  refused(id: string): boolean {
    return (this.refusedUntil.get(id) ?? 0) > this.deps.now()
  }

  /** Whether the CRM refused this sign-in's session when a pass was asked for lately: the sign-in itself is over. */
  sessionRejected(id: string): boolean {
    return (this.sessionEndedAt.get(id) ?? 0) + NO_PASS_PAUSE_MS > this.deps.now()
  }

  /** The service refused this sign-in's pass again after a new one: not allowed, and not asked again for a while. */
  markRefused(id: string): void {
    this.held.delete(id)
    this.refusedUntil.set(id, this.deps.now() + CLAUDE_SUBSCRIPTION_PASS_REFUSED_MS)
  }

  /** The pass of a sign-in that has ended, or one the service said is no good. */
  forget(id: string): void {
    this.held.delete(id)
  }

  /** The sign-in is gone for good: every trace of it goes. */
  drop(id: string): void {
    this.held.delete(id)
    this.refusedUntil.delete(id)
    this.pausedUntil.delete(id)
    this.sessionEndedAt.delete(id)
    this.failures.delete(id)
    this.blockedSignIns.delete(id)
  }

  private async ask(credential: ClaudeSubscriptionCredential): Promise<string | null> {
    this.blockedSignIns.delete(credential.id)
    try {
      const response = await this.deps.fetch(`${credential.crmUrl}/v1/org/claude-pool/pass`, {
        headers: { cookie: credential.cookie },
        redirect: 'error',
        signal: AbortSignal.timeout(CLAUDE_SUBSCRIPTION_PASS_TIMEOUT_MS)
      })
      if (response.status === 403) {
        const body = (await response.json().catch(() => null)) as { code?: unknown } | null
        if (claudeSubscriptionReplyBlocked(response.status, body)) {
          this.blockedSignIns.add(credential.id)
          this.pause(credential.id)
          return null
        }
        const code = body?.code
        if (code !== 'NOT_FROM_A_WEBSITE') {
          // The person is stopped in the CRM (CLAUDE_BLOCKED) or this is an agent's token: not allowed, and not asked again soon.
          this.markRefused(credential.id)
          return null
        }
        // The CRM took this request for one from a web page (an Origin or Sec-Fetch-Site header): a mistake on this side, not a refusal
        // of the person. The server's own fetch sends neither; wait a little and try again.
        this.pause(credential.id)
        return null
      }
      if (response.status === 401) {
        this.held.delete(credential.id)
        this.sessionEndedAt.set(credential.id, this.deps.now())
      }
      // 401 (not signed in), 503 (the CRM has no key for passes yet) and anything else: no pass now, ask again a little later.
      const body = response.ok
        ? ((await response.json().catch(() => null)) as {
            pass?: unknown
            expiresIn?: unknown
          } | null)
        : null
      if (response.ok && claudeSubscriptionReplyBlocked(response.status, body)) {
        this.blockedSignIns.add(credential.id)
      }
      if (!body || typeof body.pass !== 'string' || !PASS_SHAPE.test(body.pass)) {
        this.pause(credential.id)
        return null
      }
      const seconds =
        typeof body.expiresIn === 'number' && body.expiresIn > 0 ? body.expiresIn : 3600
      const lifeMs = seconds * 1000
      const now = this.deps.now()
      this.failures.delete(credential.id)
      this.held.set(credential.id, {
        value: body.pass,
        expiresAt: now + lifeMs,
        refreshAt: now + lifeMs / 2
      })
      return body.pass
    } catch (error) {
      if (claudeSubscriptionRequestBlocked(error)) {
        this.blockedSignIns.add(credential.id)
      }
      this.pause(credential.id)
      return null
    }
  }
}
