// A chat that meets an outage: the wait for a sign-in after a restart, and why a start found no login.

import { withTimeout } from '../../shared/concurrency/promise-timeout-fallback'
import { claudeSubscriptionCause, type ClaudeSubscriptionCause } from './claude-subscription-cause'
import {
  freeWaitingClaudeChat,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionHost
} from './claude-subscription-chat'
import type { ClaudeChatSubscriptionsDeps } from './claude-chat-subscriptions-deps'
import { ClaudeSubscriptionRecovery } from './claude-subscription-recovery'

/** A chat that starts right after a restart waits this long for the sign-in to be shown again. */
export const CLAUDE_SUBSCRIPTION_SIGN_IN_WAIT_MS = 30_000
const SIGN_IN_LOOK_MS = 500
const PENDING_READ_TIMEOUT_MS = 2_000

type Owner = { credential: { serviceUrl: string | null } | null; waiting: boolean; setUp?: boolean }

/** After a restart the sign-in is kept but not used until a browser shows it: a start waits for that, not for ever. */
export async function waitForClaudeSignIn(deps: {
  owner: () => Owner | Promise<Owner>
  signInWaitMs?: number
  signInLookMs?: number
}): Promise<void> {
  const step = deps.signInLookMs ?? SIGN_IN_LOOK_MS
  let left = deps.signInWaitMs ?? CLAUDE_SUBSCRIPTION_SIGN_IN_WAIT_MS
  while (left > 0 && (await deps.owner()).waiting) {
    await new Promise((done) => setTimeout(done, step))
    left -= step
  }
}

/** A chat that failed because the service cannot be had is remembered, and its message sent again once it can. */
export async function claudeSubscriptionNoLoginCause(
  sessionId: string,
  now: {
    owner: Owner
    chat: ClaudeSubscriptionChat | undefined
    host: ClaudeSubscriptionHost | null
    recovery: ClaudeSubscriptionRecovery
  }
): Promise<ClaudeSubscriptionCause | null> {
  const { owner, chat, host, recovery } = now
  const setUp = owner.setUp === true || owner.waiting || Boolean(owner.credential?.serviceUrl)
  if (!chat || !setUp || chat.launched?.team) {
    return null
  }
  const cause = claudeSubscriptionCause(chat.reason, chat.networkBlocked)
  const willComeBack =
    cause === 'subscriptionUnreachable' ||
    cause === 'subscriptionBlocked' ||
    // A sign-in that came after the chat gave up waiting counts too, or its message would stay unsent.
    (cause === 'subscriptionSignedOut' && (owner.waiting || owner.credential !== null))
  if (willComeBack) {
    // Never holds up the start it is asked from.
    const pending = host?.pendingSends?.(sessionId).catch(() => []) ?? Promise.resolve([])
    recovery.wait(sessionId, await withTimeout(pending, PENDING_READ_TIMEOUT_MS, []))
  }
  return cause
}

/** The look for the service while chats wait for it: once it answers, they are freed and their messages sent again. */
export function claudeSubscriptionRecovery(
  deps: ClaudeChatSubscriptionsDeps,
  now: {
    /** Signed in and on the CRM's subscriptions. */
    signedIn: () => boolean | Promise<boolean>
    /** Asks the service; true when it answers and allows the person. */
    answers: () => Promise<boolean>
    chats: () => Iterable<ClaudeSubscriptionChat>
    host: () => ClaudeSubscriptionHost | null
  }
): ClaudeSubscriptionRecovery {
  return new ClaudeSubscriptionRecovery({
    back: async () => {
      const credential = (await deps.owner()).credential
      if (!credential || !(await now.signedIn())) {
        return false
      }
      deps.resumePass?.(credential.id)
      const back = await now.answers()
      if (back) {
        for (const chat of now.chats()) {
          if (!chat.grant && chat.reason === 'service-unavailable') {
            freeWaitingClaudeChat(chat)
          }
        }
      }
      return back
    },
    resend: async (sessionId, ids) => (await now.host()?.resend?.(sessionId, ids)) ?? [],
    ...(deps.probeFirstMs ? { firstMs: deps.probeFirstMs } : {}),
    ...(deps.probeMaxMs ? { maxMs: deps.probeMaxMs } : {})
  })
}
