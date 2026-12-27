// What the Subscription page lists about the owner's Claude chats. Reads what the server holds; nothing here asks the service.

import type {
  ClaudeChatSubscription,
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionSetup
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionChat, ClaudeSubscriptionHost } from './claude-subscription-chat'

/** The page lists no more chats than this. */
const MAX_LISTED_CHATS = 100

/** Where a chat's next reply runs, and why it is on the own login if it is. Access given back since a refusal makes the old
 *  words wrong, so they are dropped. */
export function claudeChatState(
  chat: ClaudeSubscriptionChat | undefined,
  accessAllowed: boolean | undefined
): ClaudeChatSubscription {
  const stale = chat?.reason === 'not-allowed' && accessAllowed === true
  return {
    subscription: chat?.grant?.subscription ?? null,
    appliesNextReply: Boolean(chat?.launched && chat.launched.serial !== chat.serial),
    reason: chat?.grant || stale ? null : (chat?.reason ?? null),
    nextFreeAt: chat?.nextFreeAt ?? null
  }
}

/** The chats started on this server, newest first, once the service can be asked; otherwise why it cannot be. Chats of
 *  someone else, and chats not yet started, are left out. */
export function claudeSubscriptionChatList(
  owner: { credential: unknown; waiting: boolean },
  signedIn: boolean,
  allChats: Iterable<ClaudeSubscriptionChat>,
  host: ClaudeSubscriptionHost | null,
  accessAllowed: boolean | undefined
): ClaudeSubscriptionChatList {
  if (!signedIn) {
    const setup: ClaudeSubscriptionSetup = owner.credential
      ? 'not-set-up'
      : owner.waiting
        ? 'after-restart'
        : 'not-signed-in'
    return { setup, chats: [] }
  }
  const chats = [...allChats]
    .filter((chat) => chat.launched !== null && chat.reason !== 'not-yours')
    .sort((left, right) => (right.launched?.at ?? 0) - (left.launched?.at ?? 0))
    .slice(0, MAX_LISTED_CHATS)
    .map((chat) => ({
      chatId: chat.sessionId,
      name: host?.chatName?.(chat.sessionId) ?? null,
      ...claudeChatState(chat, accessAllowed)
    }))
  return { setup: 'ready', chats }
}
