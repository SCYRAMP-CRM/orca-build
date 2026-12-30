// The subscription service's routes, called with a pass the CRM gave this computer's owner (never the CRM session itself: that
// only asks the CRM for the pass). Every call is bounded: a slow or unreachable service must leave a chat behaving as it does
// without one. Errors carry codes only, never a reply's body. A reply that carries a token is read here and goes nowhere else.

import {
  claudeSubscriptionReplyBlocked,
  claudeSubscriptionRequestBlocked
} from './claude-subscription-cause'
import { retryAfterOf } from './claude-subscription-retry-after'
import type { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import type { ClaudeSubscriptionChoice } from '../../shared/claude-subscriptions/claude-subscription-status'

export const CLAUDE_SUBSCRIPTION_CRM_TIMEOUT_MS = 4_000
/** The service's routes are under this path of its address. */
export const CLAUDE_SUBSCRIPTION_POOL_PATH = '/v1/org/claude-pool'

/** `preferred`: the CRM's own choice for this person changed, and it can be given. */
export type ClaudeSubscriptionSwitchReason = 'limit' | 'near_full' | 'preferred' | 'off'

/** A lease with its token. Memory only. */
export type ClaudeSubscriptionGrant = {
  leaseId: string
  subscription: { id: string; name: string }
  token: string
}

export type ClaudeSubscriptionUsageReport = {
  calls: number
  fiveHourPercent: number | null
  weekPercent: number | null
  /** Ms. */
  fiveHourResetsAt: number | null
  weekResetsAt: number | null
}

export type ClaudeSubscriptionOrder = {
  action: 'continue' | 'switch' | 'stop'
  reason: string | null
  stopNow: boolean
}

export type ClaudeSubscriptionAccess = {
  allowed: boolean
  /** The subscription the person chose in the CRM; null is Automatic. */
  preferred: string | null
  subscriptions: ClaudeSubscriptionChoice[]
}

export type ClaudeSubscriptionReply<T> =
  | { ok: true; value: T }
  | {
      ok: false
      code: string
      nextFreeAt: number | null
      retryAfterMs?: number
      /** The network's own certificate or block page stood in the way. */
      blocked?: true
    }

const TOKEN_SHAPE = /^sk-ant-oat\d{2}-[A-Za-z0-9_-]{20,}$/

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function readGrant(body: unknown): ClaudeSubscriptionGrant | null {
  const reply = record(body)
  const subscription = record(reply?.subscription)
  const { leaseId, token } = reply ?? {}
  return typeof leaseId === 'string' &&
    typeof token === 'string' &&
    // A token goes into a process environment: nothing but a token's shape may.
    TOKEN_SHAPE.test(token) &&
    typeof subscription?.id === 'string' &&
    typeof subscription.name === 'string'
    ? { leaseId, token, subscription: { id: subscription.id, name: subscription.name } }
    : null
}

function readAccess(body: unknown): ClaudeSubscriptionAccess | null {
  const reply = record(body)
  if (!reply || !Array.isArray(reply.subscriptions)) {
    return null
  }
  return {
    allowed: reply.allowed === true,
    preferred: typeof reply.preferred === 'string' ? reply.preferred : null,
    subscriptions: reply.subscriptions.flatMap((entry) => {
      const item = record(entry)
      return item && typeof item.id === 'string' && typeof item.name === 'string'
        ? [
            {
              id: item.id,
              name: item.name,
              free: item.free === true,
              freeAt: numberOrNull(item.freeAt),
              fiveHourPercent: numberOrNull(item.fiveHourPercent),
              weekPercent: numberOrNull(item.weekPercent)
            }
          ]
        : []
    })
  }
}

function readOrder(body: unknown): ClaudeSubscriptionOrder | null {
  const reply = record(body)
  const action = reply?.action
  return action === 'continue' || action === 'switch' || action === 'stop'
    ? {
        action,
        reason: typeof reply?.reason === 'string' ? reply.reason : null,
        stopNow: reply?.stopNow === true
      }
    : null
}

/** The owner's CRM sign-in, as local-entry holds it in memory. */
export type ClaudeSubscriptionCredential = {
  id: string
  cookie: string
  crmUrl: string
  /** The service's address from the settings file; null when none is set, which turns the feature off. */
  serviceUrl: string | null
  displayName: string
  /** The CRM person's id: what the person's own choices (Settings > Subscription) are kept under. */
  userId?: string
  /** Set only when this sign-in ended because the same browser is signing in again (see local-entry-sign-in). */
  ending?: 'signing-in-again'
}

/** A start or a switch the CRM answers 503 DB_BUSY (it is busy for a moment, e.g. many chats starting after a restart) is asked
 *  again after a short random wait, while the whole attempt still fits in this time. Then the chat uses its own login. */
export const CLAUDE_SUBSCRIPTION_BUSY_BUDGET_MS = 6_000
const BUSY_WAIT_MIN_MS = 200
const BUSY_WAIT_SPAN_MS = 400
const BUSY_MAX_ATTEMPTS = 3

export type ClaudeSubscriptionBrokerDeps = {
  fetch: typeof fetch
  /** Tests only: the clock, the wait and the dice. */
  now?: () => number
  wait?: (ms: number) => Promise<void>
  random?: () => number
  /** The owner's live CRM sign-in, or null when nobody has signed in here since this server started. */
  credential: () =>
    | ClaudeSubscriptionCredential
    | null
    | Promise<ClaudeSubscriptionCredential | null>
  passes: ClaudeSubscriptionPasses
}

export class ClaudeSubscriptionBrokerClient {
  constructor(private readonly deps: ClaudeSubscriptionBrokerDeps) {}

  access(): Promise<ClaudeSubscriptionReply<ClaudeSubscriptionAccess>> {
    return this.call('GET', '/me', undefined, readAccess)
  }

  lease(input: { chatId: string; computer: string; subscriptionId?: string }) {
    return this.withBusyRetry(() => this.call('POST', '/leases', input, readGrant))
  }

  switch(
    leaseId: string,
    input: {
      reason: ClaudeSubscriptionSwitchReason
      resetsAt?: number
      subscriptionId?: string
    }
  ) {
    return this.withBusyRetry(() =>
      this.call('POST', `/leases/${encodeURIComponent(leaseId)}/switch`, input, readGrant)
    )
  }

  report(leaseId: string, usage: ClaudeSubscriptionUsageReport) {
    return this.call(
      'POST',
      `/leases/${encodeURIComponent(leaseId)}/usage`,
      // Bytes are not measurable from outside Claude's process, so none are claimed.
      { ...usage, bytesIn: 0, bytesOut: 0 },
      readOrder
    )
  }

  /** `signedInAs` is for the one moment a sign-in has just ended and its leases are given back. */
  release(leaseId: string, signedInAs?: ClaudeSubscriptionCredential) {
    return this.call(
      'DELETE',
      `/leases/${encodeURIComponent(leaseId)}`,
      undefined,
      () => true,
      signedInAs
    )
  }

  private async withBusyRetry<T>(
    attempt: () => Promise<ClaudeSubscriptionReply<T>>
  ): Promise<ClaudeSubscriptionReply<T>> {
    const now = this.deps.now ?? Date.now
    const wait =
      this.deps.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)))
    const random = this.deps.random ?? Math.random
    const began = now()
    let reply = await attempt()
    for (let tries = 1; tries < BUSY_MAX_ATTEMPTS; tries += 1) {
      const pause = BUSY_WAIT_MIN_MS + random() * BUSY_WAIT_SPAN_MS
      if (
        reply.ok ||
        reply.code !== 'DB_BUSY' ||
        now() - began + pause >= CLAUDE_SUBSCRIPTION_BUSY_BUDGET_MS
      ) {
        break
      }
      await wait(pause)
      reply = await attempt()
    }
    return reply
  }

  private async call<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body: unknown,
    read: (body: unknown) => T | null,
    signedInAs?: ClaudeSubscriptionCredential
  ): Promise<ClaudeSubscriptionReply<T>> {
    const unavailable = { ok: false as const, code: 'UNAVAILABLE', nextFreeAt: null }
    const credential = signedInAs ?? (await this.deps.credential())
    const { passes } = this.deps
    if (!credential?.serviceUrl) {
      return unavailable
    }
    try {
      // A refusal of the pass looks the same for every reason: one new pass from the CRM, and then it counts as not allowed.
      for (const fresh of [false, true]) {
        const pass = await passes.get(credential, fresh)
        if (!pass) {
          if (passes.refused(credential.id)) {
            return { ok: false, code: 'NOT_ALLOWED', nextFreeAt: null }
          }
          // The service refused the pass it had and the CRM refuses to give a new one because the session is over (a password
          // change, a disabled person): the chat goes back to this computer's own login, which "not available" would not do.
          return fresh && passes.sessionRejected(credential.id)
            ? { ok: false, code: 'NOT_SIGNED_IN', nextFreeAt: null }
            : passes.blocked(credential.id)
              ? { ...unavailable, blocked: true }
              : unavailable
        }
        const response = await this.deps.fetch(
          `${credential.serviceUrl}${CLAUDE_SUBSCRIPTION_POOL_PATH}${path}`,
          {
            method,
            headers: {
              authorization: `Bearer ${pass}`,
              ...(body === undefined ? {} : { 'content-type': 'application/json' })
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            redirect: 'error',
            signal: AbortSignal.timeout(CLAUDE_SUBSCRIPTION_CRM_TIMEOUT_MS)
          }
        )
        if (response.status === 401) {
          passes.forget(credential.id)
          if (fresh) {
            passes.markRefused(credential.id)
            return { ok: false, code: 'NOT_ALLOWED', nextFreeAt: null }
          }
          continue
        }
        const reply: unknown = await response.json().catch(() => null)
        const failure = record(reply)
        if (claudeSubscriptionReplyBlocked(response.status, reply)) {
          return { ...unavailable, blocked: true }
        }
        if (!response.ok) {
          return {
            ok: false,
            // An unknown lease, or another person's, is a 404 whatever its body says: it was released.
            code:
              typeof failure?.code === 'string'
                ? failure.code
                : response.status === 404
                  ? 'NOT_FOUND'
                  : response.status === 429
                    ? 'TOO_MANY'
                    : 'UNAVAILABLE',
            nextFreeAt: numberOrNull(failure?.nextFreeAt),
            // A 429 says when to come back (1 s for most reasons, 5 s for too many streams).
            ...(response.status === 429
              ? { retryAfterMs: retryAfterOf(response.headers.get('retry-after')) }
              : {})
          }
        }
        const value = read(reply)
        return value === null ? unavailable : { ok: true, value }
      }
      return unavailable
    } catch (error) {
      return claudeSubscriptionRequestBlocked(error)
        ? { ...unavailable, blocked: true }
        : unavailable
    }
  }
}
