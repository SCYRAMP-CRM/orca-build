// One chat's place on the team subscriptions, and the changes that can be made to it.

import type { ClaudeChatOwnLoginReason } from '../../shared/claude-subscriptions/claude-subscription-status'
import type {
  ClaudeSubscriptionBrokerClient,
  ClaudeSubscriptionGrant,
  ClaudeSubscriptionSwitchReason
} from './claude-subscription-broker-client'
import type { ClaudeSubscriptionUsageMeter } from './claude-subscription-usage-meter'

/** After the service gave nothing, a chat asks again no sooner than this. */
const RETRY_MS = 10 * 60_000
/** The service was only busy or its database out for a moment (DB_BUSY, DB_DOWN, POOL_PENDING): ask again soon, though not at every
 *  message while it stays so. Too many failures from this address (TOO_MANY) wait a little longer. */
const BUSY_RETRY_MS = 15_000
const TOO_MANY_RETRY_MS = 60_000
/** No answer at all (the service is stopped, the network is down): a failed try costs at most the 4 s limit, so ask again after 30 s. */
const UNREACHABLE_RETRY_MS = 30_000
/** The service's own idle hour for a chat's lease (contract.md, rules.js IDLE_MS). */
export const CLAUDE_SUBSCRIPTION_HELD_MS = 60 * 60_000
/** Answers that say nothing about the person's right: none came, or the service could not look it up. */
const CANNOT_SERVE_CODES = new Set(['UNAVAILABLE', 'DB_DOWN', 'DB_BUSY'])
const SOON_CODES = new Set(['DB_BUSY', 'DB_DOWN', 'POOL_PENDING'])

/** The person may not use team subscriptions: not given access, or stopped in the CRM's access-block table. */
export const isClaudeNotAllowedCode = (code: string): boolean =>
  code === 'NOT_ALLOWED' || code === 'CLAUDE_BLOCKED'

/** How long a chat that got no subscription stays on the own login before it asks again, by what the service answered. */
function retryAfterMs(code: string, toldMs = 0): number {
  if (SOON_CODES.has(code)) {
    return BUSY_RETRY_MS
  }
  if (code === 'TOO_MANY' || code === 'TOO_MANY_STREAMS') {
    // The service says when to come back (1-5 s); never sooner than a quiet 15 s, so a chat does not ask at every message.
    return Math.max(toldMs, BUSY_RETRY_MS)
  }
  // 408 TOO_SLOW is a broken or hostile caller: a minute is long enough.
  return code === 'TOO_SLOW'
    ? TOO_MANY_RETRY_MS
    : code === 'UNAVAILABLE'
      ? UNREACHABLE_RETRY_MS
      : RETRY_MS
}

export type ClaudeSubscriptionCut = {
  turnItemId: string
  resetsAt?: number
  turnEndedAt?: number
}

/** What the service needs of the server that runs the chats. */
export type ClaudeSubscriptionHost = {
  /** Only the owner's chats on this computer may take the owner's subscription. */
  coverage: (sessionId: string) => 'covered' | 'not-yours' | 'not-covered'
  isReplying: (sessionId: string) => boolean
  /** The chat's name, where it has one (for the Subscription page's list). */
  chatName?: (sessionId: string) => string | null
  /** Stop an idle agent so the next message starts a new one; owed work keeps it. */
  releaseIdleAgent: (sessionId: string) => Promise<void>
  /** The person's own messages still on their way to the chat's agent. */
  pendingSends?: (sessionId: string) => Promise<string[]>
  /** Sends those that were not delivered once more; answers with the new messages' ids. */
  resend?: (sessionId: string, messageIds: string[]) => Promise<string[]>
  /** Stop the agent and whatever it is doing, now. */
  stopAgent: (sessionId: string, why: string) => Promise<void>
  usageLimitCut: (sessionId: string) => Promise<ClaudeSubscriptionCut | null>
  /** Ask the chat to go on with the reply that was cut. */
  continueReply: (sessionId: string, cut: ClaudeSubscriptionCut | null) => Promise<void>
}

/** What a Claude stream message says about a subscription chat. */
export type ClaudeSubscriptionFrame =
  | { kind: 'call' }
  | {
      kind: 'limits'
      fiveHour: { percent: number; resetsAt: number | null } | null
      week: { percent: number; resetsAt: number | null } | null
      /** Set when Claude said the limit is reached; ms, or null when it named no time. `window`: which limit, where it said. */
      rejected?: { resetsAt: number | null; window?: 'week' | 'fiveHour' }
    }
  | { kind: 'reply-ended' }

export type ClaudeSubscriptionChat = {
  sessionId: string
  grant: ClaudeSubscriptionGrant | null
  /** Who the held grant was given to, and when the service last said it stands (0: it may not be used for a new agent). */
  grantFor: string | null
  confirmedAt: number
  /** The last try was stopped by the network's own certificate or block page. */
  networkBlocked: boolean
  /** Moves whenever a new agent would take something else than the running one did. */
  serial: number
  launched: { serial: number; team: boolean; at: number; subscriptionId?: string } | null
  reason: ClaudeChatOwnLoginReason | null
  /** Never covered until someone signs in again. */
  blocked: boolean
  retryAt: number | null
  /** When the service last refused this chat's start (the answer about the person's access must be newer than this to free it). */
  refusedAt: number
  /** No check before a message is made until then (two asks for one message, or a CRM that did not answer). */
  checkedUntil: number
  nextFreeAt: number | null
  limitResetsAt: number | null
  /** A reply hit the limit and the move for it is still to come. */
  limitPending: boolean
  handledCut: string | null
  continuedAt: number[]
  meter: ClaudeSubscriptionUsageMeter
  queue: Promise<unknown>
}

export function newClaudeSubscriptionChat(
  sessionId: string,
  meter: ClaudeSubscriptionUsageMeter
): ClaudeSubscriptionChat {
  return {
    sessionId,
    grant: null,
    grantFor: null,
    confirmedAt: 0,
    networkBlocked: false,
    serial: 0,
    launched: null,
    reason: null,
    blocked: false,
    retryAt: null,
    refusedAt: 0,
    checkedUntil: 0,
    nextFreeAt: null,
    limitResetsAt: null,
    limitPending: false,
    handledCut: null,
    continuedAt: [],
    meter,
    queue: Promise.resolve()
  }
}

/** One change to a chat at a time, so two orders cannot move it twice. */
export function inClaudeChatTurn<T>(
  chat: ClaudeSubscriptionChat,
  task: () => Promise<T>
): Promise<T> {
  const next = chat.queue.then(task, task)
  chat.queue = next.catch(() => {})
  return next
}

/** A chat that was waiting for a reason that has passed (a new sign-in, access given back) asks for a subscription at its next message. */
export function freeWaitingClaudeChat(chat: ClaudeSubscriptionChat): void {
  chat.blocked = false
  chat.retryAt = null
  chat.reason = null
}

/** Access was given back: the chats that were told "not allowed" ask for a subscription at their next message. */
export function freeNotAllowedClaudeChats(chats: Iterable<ClaudeSubscriptionChat>): void {
  for (const chat of chats) {
    if (!chat.grant && chat.reason === 'not-allowed') {
      freeWaitingClaudeChat(chat)
    }
  }
}

/** Put the chat back on the person's own login. */
export function dropClaudeSubscription(
  chat: ClaudeSubscriptionChat,
  reason: ClaudeChatOwnLoginReason
): void {
  if (chat.grant) {
    chat.grant = null
    chat.serial += 1
  }
  chat.confirmedAt = 0
  chat.meter.reset()
  chat.reason = reason
}

export class ClaudeSubscriptionLeases {
  constructor(
    private readonly deps: {
      broker: ClaudeSubscriptionBrokerClient
      now: () => number
      computer: () => string
      onHeld: () => void
      /** Who is signed in; a held grant is only ever used again for the same person. */
      person?: () => string | null | Promise<string | null>
    }
  ) {}

  /** The chat goes back to the own login: its lease is given back to the service (best effort, in the background), so the
   *  service does not count a chat that no longer uses the subscription. */
  giveBack(leaseId: string): void {
    void this.deps.broker.release(leaseId).catch(() => {})
  }

  /** Lease this chat a subscription, or keep the one the service still holds for it. */
  async acquire(chat: ClaudeSubscriptionChat): Promise<ClaudeSubscriptionGrant | null> {
    const reply = await this.deps.broker.lease({
      chatId: chat.sessionId,
      computer: this.deps.computer()
    })
    if (reply.ok) {
      await this.take(chat, reply.value)
      return reply.value
    }
    const { code, nextFreeAt, retryAfterMs: told } = reply
    chat.networkBlocked = reply.blocked === true
    if (CANNOT_SERVE_CODES.has(code) && (await this.stillHeld(chat))) {
      // No answer is not a no: this chat, and only this chat, goes on with what it was given.
      chat.retryAt = this.deps.now() + retryAfterMs(code, told)
      return chat.grant
    }
    chat.nextFreeAt = nextFreeAt
    chat.refusedAt = this.deps.now()
    chat.retryAt =
      code === 'NONE_FREE' && nextFreeAt ? nextFreeAt : this.deps.now() + retryAfterMs(code, told)
    dropClaudeSubscription(
      chat,
      code === 'NONE_FREE'
        ? 'none-free'
        : isClaudeNotAllowedCode(code)
          ? 'not-allowed'
          : code === 'NOT_SIGNED_IN'
            ? 'not-signed-in'
            : 'service-unavailable'
    )
    return null
  }

  /** The service holds a chat's lease for one idle hour after it last heard of it; past that the hand-out has ended. */
  private async stillHeld(chat: ClaudeSubscriptionChat): Promise<boolean> {
    return (
      chat.grant !== null &&
      chat.confirmedAt > 0 &&
      this.deps.now() - chat.confirmedAt < CLAUDE_SUBSCRIPTION_HELD_MS &&
      chat.grantFor === ((await this.deps.person?.()) ?? null)
    )
  }

  /** Move the chat to another subscription, which the service chooses. False leaves it where it was, unless refused. */
  async move(
    chat: ClaudeSubscriptionChat,
    reason: ClaudeSubscriptionSwitchReason,
    resetsAt?: number
  ): Promise<boolean> {
    const grant = chat.grant
    if (!grant) {
      return false
    }
    const reply = await this.deps.broker.switch(grant.leaseId, {
      reason,
      ...(resetsAt === undefined ? {} : { resetsAt })
    })
    if (reply.ok) {
      await this.take(chat, reply.value)
      return true
    }
    chat.nextFreeAt = reply.nextFreeAt
    if (
      isClaudeNotAllowedCode(reply.code) ||
      reply.code === 'NOT_FOUND' ||
      reply.code === 'NOT_SIGNED_IN'
    ) {
      // A lease the service no longer holds (404) is a released one: the next message asks for a new lease.
      dropClaudeSubscription(
        chat,
        isClaudeNotAllowedCode(reply.code)
          ? 'not-allowed'
          : reply.code === 'NOT_SIGNED_IN'
            ? 'not-signed-in'
            : 'service-unavailable'
      )
    } else if (reply.code === 'NONE_FREE') {
      chat.reason = 'none-free'
    } else {
      // The CRM did not answer or was busy: if the subscription has to go (turned off), it goes for the reason that is true.
      chat.reason = 'service-unavailable'
    }
    return false
  }

  private async take(chat: ClaudeSubscriptionChat, grant: ClaudeSubscriptionGrant): Promise<void> {
    if (chat.grant?.token !== grant.token) {
      chat.serial += 1
      chat.meter.reset()
    }
    chat.grant = grant
    chat.grantFor = (await this.deps.person?.()) ?? null
    chat.confirmedAt = this.deps.now()
    chat.networkBlocked = false
    chat.reason = null
    chat.retryAt = null
    chat.nextFreeAt = null
    this.deps.onHeld()
  }
}
