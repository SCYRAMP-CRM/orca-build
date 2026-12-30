// While a reply runs on a subscription, the CRM is told the use so far every few minutes and asked whether to go on.

import type { ClaudeSubscriptionChat, ClaudeSubscriptionHost } from './claude-subscription-chat'

export function startClaudeSubscriptionReplyChecks(
  chats: () => Iterable<ClaudeSubscriptionChat>,
  host: () => ClaudeSubscriptionHost | null,
  everyMs: number,
  stopped: () => void
): () => void {
  // A lease starts the watchdog. End it when the last grant has been released.
  const check = (): void => {
    let held = false
    for (const chat of chats()) {
      if (!chat.grant) {
        continue
      }
      held = true
      if (chat.launched?.team && host()?.isReplying(chat.sessionId)) {
        chat.meter.flush()
      }
    }
    if (!held) {
      stopped()
      return
    }
    timer = setTimeout(check, everyMs)
    timer.unref?.()
  }
  let timer = setTimeout(check, everyMs)
  timer.unref?.()
  return () => clearTimeout(timer)
}
