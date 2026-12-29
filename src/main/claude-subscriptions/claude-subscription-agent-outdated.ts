// Whether a chat that has a sign-in should have its running agent replaced before its next message.

import type { ClaudeSubscriptionAccess } from './claude-subscription-broker-client'
import {
  freeNotAllowedClaudeChats,
  inClaudeChatTurn,
  type ClaudeSubscriptionChat,
  type ClaudeSubscriptionLeases
} from './claude-subscription-chat'
import {
  checkClaudeSubscriptionBeforeMessage,
  type ClaudeSubscriptionCheckDeps
} from './claude-subscription-orders'

export function claudeSubscriptionAgentOutdated(
  chat: ClaudeSubscriptionChat,
  now: {
    checkDeps: () => ClaudeSubscriptionCheckDeps
    leases: ClaudeSubscriptionLeases
    now: () => number
    coverage: () => 'covered' | 'not-yours' | 'not-covered'
    /** The person's access, asked again when the last answer is old. */
    access: () => Promise<{ value: ClaudeSubscriptionAccess; at: number } | null>
  }
): Promise<boolean> {
  return inClaudeChatTurn(chat, async () => {
    if (chat.launched?.team) {
      // The check before a message: the CRM may have turned this subscription off, or filled it.
      await checkClaudeSubscriptionBeforeMessage(chat, now.checkDeps())
      return chat.launched.serial !== chat.serial
    }
    if (chat.blocked) {
      return false
    }
    if (chat.grant && chat.launched?.serial !== chat.serial) {
      return true
    }
    if (chat.retryAt !== null && now.now() < chat.retryAt) {
      // Told "not allowed": ask the service again (at most once a minute) rather than wait out ten: access may be given since.
      if (chat.reason === 'not-allowed') {
        const access = await now.access()
        // Only an answer newer than the refusal says it is over (an older "allowed" is the very thing the refusal disagreed with).
        if (access?.value.allowed && access.at > chat.refusedAt) {
          freeNotAllowedClaudeChats([chat])
        }
      }
      if (chat.retryAt !== null && now.now() < chat.retryAt) {
        return false
      }
    }
    // An agent on the own login is replaced only once a subscription is really in hand.
    return now.coverage() === 'covered' && (await now.leases.acquire(chat)) !== null
  })
}
