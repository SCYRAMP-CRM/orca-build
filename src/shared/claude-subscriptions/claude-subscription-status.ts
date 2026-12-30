// What a client may know about the team subscriptions its Claude chats use. No token is ever here.

import type { ClaudeChatLoginUse } from './claude-chat-login-use'

export type ClaudeSubscriptionChoice = {
  id: string
  name: string
  /** False while it is at its limit or turned off. */
  free: boolean
  /** When a subscription at its limit is free again, in ms. */
  freeAt: number | null
  fiveHourPercent: number | null
  weekPercent: number | null
}

/** Why a chat is on the person's own Claude login. */
export type ClaudeChatOwnLoginReason =
  | 'not-signed-in'
  /** The chat was started by or for someone else. */
  | 'not-yours'
  /** It runs somewhere or in a way team subscriptions do not reach. */
  | 'not-covered'
  | 'claude-too-old'
  | 'not-allowed'
  | 'none-free'
  | 'service-unavailable'
  /** The person chose this computer's own login for Claude chats (Settings > Subscription). */
  | 'chose-local'

export type ClaudeChatSubscription = {
  /** The subscription the chat's next reply uses; null on the person's own login. */
  subscription: { id: string; name: string } | null
  /** The chat's running agent still holds another login until its next reply. */
  appliesNextReply: boolean
  /** Null while a subscription is in use, or before the chat's first start. */
  reason: ClaudeChatOwnLoginReason | null
  /** When a subscription is next free, in ms, where the service said. */
  nextFreeAt: number | null
}

/** Where the person's Claude chats get their login: this computer's own (`local`), or a subscription the CRM gives (`crm`). */
export type ClaudeSubscriptionSource = 'local' | 'crm'

export type ClaudeSubscriptionStatus = {
  signedIn: boolean
  /** The person's choice; `crm` until they make one. */
  source: ClaudeSubscriptionSource
  /** The CRM account signed in here. */
  username: string | null
  /** Null until the service has answered. */
  allowed: boolean | null
  /** The subscription the person chose for their chats (Settings > Subscription); null is Automatic. */
  preferred: string | null
  /** Whether the person may change that choice here: only the CRM's administrator may. Null where Orca has not asked. */
  canChoose: boolean | null
  subscriptions: ClaudeSubscriptionChoice[]
  chat: ClaudeChatSubscription | null
  /** With a chat asked about: the login it is on and its use. Absent from an older host. */
  chatUse?: ClaudeChatLoginUse
  /** The last sign-in or service problem, in words for the person. */
  problem: string | null
}

export const CLAUDE_SUBSCRIPTION_SIGNED_OUT: ClaudeSubscriptionStatus = {
  signedIn: false,
  source: 'crm',
  username: null,
  allowed: null,
  preferred: null,
  canChoose: null,
  subscriptions: [],
  chat: null,
  problem: null
}

/** How saving the choice of subscription went. `not-administrator`: the CRM only lets its administrator choose. */
export type ClaudeSubscriptionPreferredResult = {
  result: 'saved' | 'not-administrator' | 'failed'
  status: ClaudeSubscriptionStatus
}

/** Why the service cannot be asked on this computer, or `ready` when it can. */
export type ClaudeSubscriptionSetup = 'ready' | 'not-set-up' | 'not-signed-in' | 'after-restart'

/** One of the person's Claude chats and where its next reply runs. No token is ever here. */
export type ClaudeSubscriptionChatRow = {
  chatId: string
  /** The chat's name, where it has one. */
  name: string | null
  subscription: { id: string; name: string } | null
  appliesNextReply: boolean
  reason: ClaudeChatOwnLoginReason | null
  nextFreeAt: number | null
}

export type ClaudeSubscriptionChatList = {
  setup: ClaudeSubscriptionSetup
  /** Newest first; empty while the service cannot be asked. */
  chats: ClaudeSubscriptionChatRow[]
}
