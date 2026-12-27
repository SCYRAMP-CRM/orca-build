// While a reply runs on a subscription, the CRM is told the use so far every few minutes and asked whether to go on.

import type { ClaudeSubscriptionChat, ClaudeSubscriptionHost } from './claude-subscription-chat'

export function startClaudeSubscriptionReplyChecks(
  chats: () => Iterable<ClaudeSubscriptionChat>,
  host: () => ClaudeSubscriptionHost | null,
  everyMs: number
): ReturnType<typeof setInterval> {
  const timer = setInterval(() => {
    for (const chat of chats()) {
      if (chat.grant && chat.launched?.team && host()?.isReplying(chat.sessionId)) {
        chat.meter.flush()
      }
    }
  }, everyMs)
  timer.unref?.()
  return timer
}
