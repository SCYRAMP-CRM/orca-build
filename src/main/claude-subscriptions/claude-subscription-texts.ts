// What the server says while it has no CRM sign-in to ask the CRM with. Plain words, and never a reason to stop a chat:
// the chat runs on this computer's own Claude login.

export const CLAUDE_SUBSCRIPTION_NOT_SIGNED_IN =
  'Team subscriptions need the CRM sign-in that opens Orca, and none is held on this computer now. Claude chats use this computer’s own Claude login.'

export const CLAUDE_SUBSCRIPTION_NOT_SET_UP =
  'Team subscriptions are not set up on this computer (no subscription service is named in its settings). Claude chats use this computer’s own Claude login.'

export const CLAUDE_SUBSCRIPTION_AFTER_RESTART =
  'This computer’s Orca server was restarted and keeps no sign-in across a restart. Open Orca in your browser to use team subscriptions. Until then Claude chats use this computer’s own Claude login.'

/** The words for a server that has no sign-in (or no service) to ask with. */
export function claudeSubscriptionSignedOutText(owner: {
  credential: unknown
  waiting: boolean
}): string {
  return owner.credential
    ? CLAUDE_SUBSCRIPTION_NOT_SET_UP
    : owner.waiting
      ? CLAUDE_SUBSCRIPTION_AFTER_RESTART
      : CLAUDE_SUBSCRIPTION_NOT_SIGNED_IN
}
