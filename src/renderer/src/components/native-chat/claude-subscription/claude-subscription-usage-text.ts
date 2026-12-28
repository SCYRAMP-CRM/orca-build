// A subscription's use in a few words, shared by Settings > Subscription (the CRM tab and the choice list).

import type { useTranslate } from '@/i18n/use-translate'
import type { ClaudeSubscriptionChoice } from '../../../../../shared/claude-subscriptions/claude-subscription-status'

type Translate = ReturnType<typeof useTranslate>

export const clock = (at: number): string =>
  new Date(at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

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
