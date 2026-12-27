// The chat's subscription in the composer bar, read only: the subscription's name, or "Own login". Choosing where Claude chats
// get their login is Settings > Subscription (Local or CRM); choosing a subscription is the CRM's. The CRM sign-in is Orca's own.

import { useContext } from 'react'
import { Ticket } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type {
  ClaudeChatSubscription,
  ClaudeSubscriptionChoice
} from '../../../../../shared/claude-subscriptions/claude-subscription-status'
import { NativeChatClaudeSubscriptionContext } from './native-chat-claude-subscription'

type Translate = ReturnType<typeof useTranslate>

export const clock = (at: number): string =>
  new Date(at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

function ownLoginText(chat: ClaudeChatSubscription | null, t: Translate): string | null {
  switch (chat?.reason) {
    case 'not-yours':
      return t(
        'components.native-chat.claudeSubscription.notYours',
        'This chat was started for someone else, so it uses this computer’s Claude login.'
      )
    case 'not-covered':
      return t(
        'components.native-chat.claudeSubscription.notCovered',
        'This chat’s Claude setup cannot use a subscription, so it uses your own login.'
      )
    case 'claude-too-old':
      return t(
        'components.native-chat.claudeSubscription.claudeTooOld',
        'Update Claude Code to use subscriptions. This chat uses your own login.'
      )
    case 'not-allowed':
      return t(
        'components.native-chat.claudeSubscription.notAllowed',
        'You have not been given access to subscriptions. This chat uses your own login.'
      )
    case 'none-free':
      return chat.nextFreeAt
        ? t(
            'components.native-chat.claudeSubscription.noneFreeUntil',
            'No subscription is free until {{time}}. This chat uses your own login.',
            { time: clock(chat.nextFreeAt) }
          )
        : t(
            'components.native-chat.claudeSubscription.noneFree',
            'No subscription is free. This chat uses your own login.'
          )
    case 'chose-local':
      return t(
        'components.native-chat.claudeSubscription.choseLocal',
        'Claude chats use this computer’s own login. You can change that in Settings, Subscription.'
      )
    case 'service-unavailable':
      return t(
        'components.native-chat.claudeSubscription.unavailable',
        'The subscription service did not answer. This chat uses your own login.'
      )
    default:
      return null
  }
}

/** A subscription's use in a few words: 5-hour and week use, or when it is free again. */
export function usageText(choice: ClaudeSubscriptionChoice, t: Translate): string {
  if (!choice.free) {
    return choice.freeAt
      ? t('components.native-chat.claudeSubscription.freeAt', 'Free {{time}}', {
          time: clock(choice.freeAt)
        })
      : t('components.native-chat.claudeSubscription.off', 'Not available')
  }
  return [
    choice.fiveHourPercent === null
      ? null
      : t('components.native-chat.claudeSubscription.fiveHour', '5h {{percent}}%', {
          percent: Math.round(choice.fiveHourPercent)
        }),
    choice.weekPercent === null
      ? null
      : t('components.native-chat.claudeSubscription.week', 'week {{percent}}%', {
          percent: Math.round(choice.weekPercent)
        })
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The chat's label and, as its tooltip, why it is on the own login. Nothing here can be clicked. */
export function NativeChatClaudeSubscriptionControl(): React.JSX.Element | null {
  const t = useTranslate()
  const control = useContext(NativeChatClaudeSubscriptionContext)
  if (!control) {
    return null
  }
  const { status } = control
  const title = t('components.native-chat.claudeSubscription.title', 'Claude subscription')
  const ownLogin = t('components.native-chat.claudeSubscription.ownLogin', 'Own login')
  const subscription = status.signedIn ? status.chat?.subscription : null
  const label = subscription?.name ?? ownLogin
  const emptyPool =
    status.signedIn &&
    status.source === 'crm' &&
    status.allowed === true &&
    status.subscriptions.length === 0
  // Why the chat is on the own login, when it is: the reason, or the CRM's words when nothing is in the pool.
  const why = subscription
    ? null
    : !status.signedIn
      ? (status.problem ??
        t(
          'components.native-chat.claudeSubscription.notSignedIn',
          'Team subscriptions need the CRM sign-in that opens Orca. This chat uses this computer’s own Claude login.'
        ))
      : emptyPool
        ? t(
            'components.native-chat.claudeSubscription.empty',
            'No subscription is in the pool yet. Adding one in the CRM is not enough: switch on "In the pool" for it on the CRM Subscriptions page.'
          )
        : (ownLoginText(status.chat, t) ?? status.problem)
  const nextReply = status.chat?.appliesNextReply
    ? t(
        'components.native-chat.claudeSubscription.nextReply',
        'The change applies from the next reply.'
      )
    : null
  const tooltip = [why, nextReply].filter(Boolean).join(' ')
  return (
    <span
      className="inline-flex h-6 items-center gap-1 px-1.5 text-xs text-muted-foreground"
      title={tooltip || title}
      aria-label={`${title}: ${label}${tooltip ? `. ${tooltip}` : ''}`}
      data-testid="claude-subscription-label"
    >
      <Ticket className="size-3.5" aria-hidden />
      <span data-composer-label className="max-w-32 truncate">
        {label}
      </span>
    </span>
  )
}
