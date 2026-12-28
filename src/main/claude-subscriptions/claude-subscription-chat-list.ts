// What the Subscription page lists about the owner's Claude chats. Reads what the server holds; nothing here asks the service.

import type { ClaudeSubscriptionAccess } from './claude-subscription-broker-client'
import type {
  ClaudeChatSubscription,
  ClaudeSubscriptionStatus,
  ClaudeSubscriptionChatList,
  ClaudeSubscriptionSetup,
  ClaudeSubscriptionSource
} from '../../shared/claude-subscriptions/claude-subscription-status'
import type { ClaudeSubscriptionChat, ClaudeSubscriptionHost } from './claude-subscription-chat'

/** The page lists no more chats than this. */
const MAX_LISTED_CHATS = 100

/** Where a chat's next reply runs, and why it is on the own login if it is. Access given back since a refusal makes the old
 *  words wrong, so they are dropped. */
export function claudeChatState(
  chat: ClaudeSubscriptionChat | undefined,
  accessAllowed: boolean | undefined,
  source: ClaudeSubscriptionSource
): ClaudeChatSubscription {
  const stale = chat?.reason === 'not-allowed' && accessAllowed === true
  // The person chose this computer's own login: that is the reason, unless the chat cannot take a subscription at all.
  const reason =
    source === 'local' && chat?.reason !== 'not-yours' && chat?.reason !== 'not-covered'
      ? 'chose-local'
      : (chat?.reason ?? null)
  return {
    subscription: chat?.grant?.subscription ?? null,
    appliesNextReply: Boolean(chat?.launched && chat.launched.serial !== chat.serial),
    reason: chat?.grant || stale ? null : reason,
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
  accessAllowed: boolean | undefined,
  source: ClaudeSubscriptionSource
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
      ...claudeChatState(chat, accessAllowed, source)
    }))
  return { setup: 'ready', chats }
}

/** The status of a signed-in person: their choice, what the service last said, and the chat asked about (if one was). */
export function claudeSubscriptionStatus(input: {
  username: string | null
  source: ClaudeSubscriptionSource
  access: ClaudeSubscriptionAccess | undefined
  chat: ClaudeSubscriptionChat | undefined
  withChat: boolean
  problem: string | null
}): ClaudeSubscriptionStatus {
  const { access } = input
  return {
    signedIn: true,
    source: input.source,
    username: input.username,
    allowed: access?.allowed ?? null,
    preferred: access?.preferred ?? null,
    canChoose: null,
    subscriptions: access?.subscriptions ?? [],
    chat: input.withChat ? claudeChatState(input.chat, access?.allowed, input.source) : null,
    problem: input.problem
  }
}
