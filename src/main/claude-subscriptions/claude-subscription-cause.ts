// Why a subscription cannot be had, told apart for the chat, a worker that cannot start and a call.

import type { ClaudeChatOwnLoginReason } from '../../shared/claude-subscriptions/claude-subscription-status'
import { AGENT_SESSION_FAILURE_COPY } from '../../shared/agent-session/failures/agent-session-failure-copy'

export type ClaudeSubscriptionCause =
  | 'subscriptionUnreachable'
  | 'subscriptionBlocked'
  | 'subscriptionSignedOut'
  | 'subscriptionLimit'

/** A certificate this computer does not trust for the address: something on the network answers in the service's place. */
const INTERCEPTED_CERT_CODES = new Set([
  'SELF_SIGNED_CERT_IN_CHAIN',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'CERT_UNTRUSTED',
  'ERR_TLS_CERT_ALTNAME_INVALID'
])

/** Whether a request that threw was stopped by the network's own certificate. */
export function claudeSubscriptionRequestBlocked(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth += 1) {
    const { code, cause } = current as { code?: unknown; cause?: unknown }
    if (typeof code === 'string' && INTERCEPTED_CERT_CODES.has(code)) {
      return true
    }
    current = cause
  }
  return false
}

/** Whether an answer is a web filter's page: the service and the CRM always answer in JSON. */
export function claudeSubscriptionReplyBlocked(status: number, body: unknown): boolean {
  return body === null && (status === 403 || status === 200)
}

/** Null where the reason is not one of these (the person's own choice, no access, a chat that is not covered). */
export function claudeSubscriptionCause(
  reason: ClaudeChatOwnLoginReason | null,
  blocked: boolean
): ClaudeSubscriptionCause | null {
  switch (reason) {
    case 'service-unavailable':
      return blocked ? 'subscriptionBlocked' : 'subscriptionUnreachable'
    case 'not-signed-in':
      return 'subscriptionSignedOut'
    case 'none-free':
      return 'subscriptionLimit'
    default:
      return null
  }
}

export function claudeSubscriptionCauseSentence(cause: ClaudeSubscriptionCause): string {
  return AGENT_SESSION_FAILURE_COPY[cause]
}
