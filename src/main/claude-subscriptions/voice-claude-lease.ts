// One voice talk's Claude subscription: borrowed from the CRM's service for the signed-in person exactly as a Claude chat borrows
// it (the same lease, pass, check and give-back code), renewed while the talk lasts, and given back at its end. The voice talk is
// a chat with no agent behind it: `onToken` is where the token goes (the environment of the next Claude process, memory only)
// and `onStop` is where a plain message goes when the talk may not go on.
//
// The token is never written, logged or put in a message here: it leaves this module only through `onToken`.

import type { ClaudeChatOwnLoginReason } from '../../shared/claude-subscriptions/claude-subscription-status'
import {
  ClaudeSubscriptionBrokerClient,
  type ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import {
  ClaudeSubscriptionLeases,
  dropClaudeSubscription,
  inClaudeChatTurn,
  newClaudeSubscriptionChat,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionHost
} from './claude-subscription-chat'
import {
  claudeSubscriptionCause,
  claudeSubscriptionCauseSentence,
  type ClaudeSubscriptionCause
} from './claude-subscription-cause'
import { followClaudeSubscriptionReport } from './claude-subscription-orders'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import { ClaudeSubscriptionUsageMeter } from './claude-subscription-usage-meter'

export { ClaudeSubscriptionPasses }

/** While a talk lasts the service is asked this often (the same as a chat's reply check; the contract says five minutes at most). */
export const VOICE_CLAUDE_RENEW_MS = 4 * 60_000

export type VoiceClaudeLeaseStart =
  | { ok: true; subscription: string }
  | {
      ok: false
      reason: ClaudeChatOwnLoginReason | null
      message: string
      cause: ClaudeSubscriptionCause | null
    }

export type VoiceClaudeLeaseDeps = {
  /** The signed-in person's CRM sign-in as the caller holds it (read again for every call, so a sign-out is seen). */
  credential: () =>
    | ClaudeSubscriptionCredential
    | null
    | Promise<ClaudeSubscriptionCredential | null>
  fetch?: typeof fetch
  /** One per process, so a pass is asked for once, not once per talk. */
  passes?: ClaudeSubscriptionPasses
  /** Names the lease at the service (`voice-<talk>`); one talk, one lease. */
  talkId: string
  /** Another caller's own name in place of `voice`. */
  name?: string
  computer: () => string
  /** The newest token: at the start, and again after every move to another subscription. */
  onToken: (token: string) => void
  /** The talk may not go on: the message says why in plain words. The lease is already given back. */
  onStop: (message: string) => void
  now?: () => number
  renewMs?: number
}

/** The words for a talk that has no subscription (at its start) or lost it (while it lasts). */
export function voiceClaudeMessage(
  reason: ClaudeChatOwnLoginReason | null,
  nextFreeAt: number | null,
  lost: boolean,
  blocked = false
): string {
  if (lost && reason !== 'not-allowed' && reason !== 'not-signed-in' && reason !== 'none-free') {
    return 'The Claude subscription this talk was using was taken away.'
  }
  switch (reason) {
    case 'not-allowed':
      return 'You have not been given access to the shared Claude subscriptions. Ask the owner to switch you on in the CRM.'
    case 'none-free':
      return nextFreeAt
        ? `No Claude subscription is free right now. One is free again about ${new Date(nextFreeAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
        : 'No Claude subscription is free right now. Try again in a little while.'
    case 'not-signed-in':
      return 'The CRM sign-in has ended. Sign in again, then start the talk again.'
    default:
      return claudeSubscriptionCauseSentence(
        blocked ? 'subscriptionBlocked' : 'subscriptionUnreachable'
      )
  }
}

export class VoiceClaudeLease {
  private readonly chat: ClaudeSubscriptionChat
  private readonly leases: ClaudeSubscriptionLeases
  private readonly broker: ClaudeSubscriptionBrokerClient
  private readonly host: ClaudeSubscriptionHost
  private timer: ReturnType<typeof setTimeout> | null = null
  private ended = false
  private given: string | null = null

  constructor(private readonly deps: VoiceClaudeLeaseDeps) {
    const now = deps.now ?? Date.now
    this.broker = new ClaudeSubscriptionBrokerClient({
      fetch: deps.fetch ?? ((input, init) => fetch(input, init)),
      credential: deps.credential,
      passes: deps.passes ?? new ClaudeSubscriptionPasses()
    })
    this.leases = new ClaudeSubscriptionLeases({
      broker: this.broker,
      now,
      computer: deps.computer,
      onHeld: () => {}
    })
    this.chat = newClaudeSubscriptionChat(
      `${deps.name ?? 'voice'}-${deps.talkId}`,
      new ClaudeSubscriptionUsageMeter(() => {}, now)
    )
    // There is no agent to stop or move: an order that says "now" ends the talk.
    this.host = {
      coverage: () => 'covered',
      isReplying: () => false,
      releaseIdleAgent: async () => {},
      stopAgent: async () => {},
      usageLimitCut: async () => null,
      continueReply: async () => {}
    }
  }

  /** Borrow a token for the talk. On a refusal nothing is held and no timer runs. */
  async start(): Promise<VoiceClaudeLeaseStart> {
    const grant = await this.leases.acquire(this.chat)
    if (!grant) {
      return {
        ok: false,
        reason: this.chat.reason,
        message: voiceClaudeMessage(
          this.chat.reason,
          this.chat.nextFreeAt,
          false,
          this.chat.networkBlocked
        ),
        cause: claudeSubscriptionCause(this.chat.reason, this.chat.networkBlocked)
      }
    }
    this.give(grant.token)
    this.scheduleRenewal()
    return { ok: true, subscription: grant.subscription.name }
  }

  /** The plain check the chats make: the service's order is followed, a move gives a new token, a stop ends the talk. */
  async renew(): Promise<void> {
    if (this.ended) {
      return
    }
    await inClaudeChatTurn(this.chat, async () => {
      const grant = this.chat.grant
      if (!grant || this.ended) {
        return
      }
      const told = this.chat.serial
      const reply = await this.broker.report(grant.leaseId, this.chat.meter.plainReport())
      await followClaudeSubscriptionReport(this.chat, reply, told, grant.leaseId, {
        broker: this.broker,
        leases: this.leases,
        host: this.host,
        now: this.deps.now ?? Date.now
      })
    }).catch(() => {})
    this.settle()
  }

  /** The reply the voice was getting from Claude ran into the subscription's limit: move to another one now. */
  async limitReached(resetsAt?: number): Promise<void> {
    if (this.ended || !this.chat.grant) {
      return
    }
    await inClaudeChatTurn(this.chat, async () => {
      // A limit that no other subscription can take over ends the talk: it would only get refusals.
      if (!(await this.leases.move(this.chat, 'limit', resetsAt)) && this.chat.grant) {
        this.leases.giveBack(this.chat.grant.leaseId)
        dropClaudeSubscription(this.chat, this.chat.reason ?? 'none-free')
      }
    }).catch(() => {})
    this.settle()
  }

  /**
   * The talk is over: the subscription is given back. `signedInAs` is for the one moment a CRM sign-in has just ended and its
   * lease is handed back with the credential that ended, as the chats do.
   */
  async end(signedInAs?: ClaudeSubscriptionCredential): Promise<void> {
    if (this.ended) {
      return
    }
    this.ended = true
    this.close()
    const grant = this.chat.grant
    this.chat.grant = null
    this.given = null
    if (grant) {
      await this.broker.release(grant.leaseId, signedInAs).catch(() => {})
    }
  }

  private scheduleRenewal(): void {
    if (this.ended || !this.chat.grant || this.timer) {
      return
    }
    // Wait for the previous report to settle before scheduling another. End clears this timer.
    this.timer = setTimeout(async () => {
      try {
        await this.renew()
      } finally {
        this.timer = null
        this.scheduleRenewal()
      }
    }, this.deps.renewMs ?? VOICE_CLAUDE_RENEW_MS)
    this.timer.unref?.()
  }

  private close(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private give(token: string): void {
    if (token !== this.given) {
      this.given = token
      this.deps.onToken(token)
    }
  }

  /** After any change: a new token is handed on, a lost subscription ends the talk with the reason. */
  private settle(): void {
    if (this.ended) {
      return
    }
    const grant = this.chat.grant
    if (grant) {
      this.give(grant.token)
      return
    }
    this.ended = true
    this.close()
    this.given = null
    this.deps.onStop(voiceClaudeMessage(this.chat.reason, this.chat.nextFreeAt, true))
  }
}
