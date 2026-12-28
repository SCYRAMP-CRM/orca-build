// The one short notice a Claude chat shows when it has no usable login. While all is well it shows nothing, and it never names a
// subscription: which one a person's chats use is chosen in Settings > Subscription.

import { useContext } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '../../../store/index'
import { isConfirmedSignedOut } from '../../status-bar/usage/usage-roster-row-state'
import type { ClaudeSubscriptionStatus } from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { clock } from './claude-subscription-usage-text'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

type Translate = ReturnType<typeof useTranslate>

/** What this computer's own Claude login looks like to Orca: `signed-out` is proven, `unknown` is no reading yet. */
export type LocalClaudeLogin = 'signed-in' | 'signed-out' | 'unknown'

const KEY = 'components.native-chat.claudeSubscription'

/** Why the chat has no subscription, in a plain sentence; null when it has none to give or the chat is fine. */
function crmReason(status: ClaudeSubscriptionStatus, t: Translate): string | null {
  if (!status.signedIn) {
    return t(
      `${KEY}.notSignedIn`,
      'No subscription can be used here: this computer holds no CRM sign-in.'
    )
  }
  const chat = status.chat
  if (!chat || chat.subscription) {
    return null
  }
  if (status.allowed === true && status.subscriptions.length === 0) {
    return t(`${KEY}.empty`, 'No subscription is in the pool yet.')
  }
  switch (chat.reason) {
    case 'none-free':
      return chat.nextFreeAt
        ? t(`${KEY}.noneFreeUntil`, 'No subscription is free until {{time}}.', {
            time: clock(chat.nextFreeAt)
          })
        : t(`${KEY}.noneFree`, 'No subscription is free.')
    case 'not-allowed':
      return t(`${KEY}.notAllowed`, 'You have not been given access to subscriptions.')
    case 'service-unavailable':
      return t(`${KEY}.unavailable`, 'The subscription service did not answer.')
    case 'claude-too-old':
      return t(`${KEY}.claudeTooOld`, 'Claude Code is too old to use a subscription.')
    case 'not-signed-in':
      return t(
        `${KEY}.notSignedIn`,
        'No subscription can be used here: this computer holds no CRM sign-in.'
      )
    default:
      return null
  }
}

/**
 * The notice, or null while all is well. A chat on a subscription says nothing. A chat on this computer's own login says
 * nothing either, unless that login is not there: then the person is told why it has none and where to change it.
 */
export function claudeSubscriptionNotice(
  status: ClaudeSubscriptionStatus,
  local: LocalClaudeLogin,
  t: Translate
): string | null {
  if (status.signedIn && status.source === 'local') {
    return local === 'signed-out'
      ? t(`${KEY}.noLocalLogin`, 'No Claude login is signed in on this computer.')
      : null
  }
  // The own login is a fine place to fall back to while it is known to be there.
  return local === 'signed-in' ? null : crmReason(status, t)
}

/** The notice for the chat on screen, or null; the composer adds its place in the bar only when there is one. */
export function useClaudeSubscriptionNotice(): string | null {
  const t = useTranslate()
  const control = useContext(NativeChatClaudeSubscriptionContext)
  const usage = useAppStore((state) => state.rateLimits.claude)
  if (!control) {
    return null
  }
  const local: LocalClaudeLogin =
    usage === null ? 'unknown' : isConfirmedSignedOut(usage) ? 'signed-out' : 'signed-in'
  return claudeSubscriptionNotice(control.status, local, t)
}
