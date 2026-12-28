// The chat's one notice when it has no usable login (see claude-subscription-notice.ts): why, and a way to Settings,
// Subscription, where the person chooses. It never shows a subscription's name, and while all is well it is not drawn at all.

import { CircleAlert } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '../../../store/index'
import { useClaudeSubscriptionNotice } from './claude-subscription-notice'

export function NativeChatClaudeSubscriptionControl(): React.JSX.Element | null {
  const t = useTranslate()
  const notice = useClaudeSubscriptionNotice()
  const openSettingsTarget = useAppStore((state) => state.openSettingsTarget)
  const openSettingsPage = useAppStore((state) => state.openSettingsPage)
  if (!notice) {
    return null
  }
  const where = t('components.native-chat.claudeSubscription.settings', 'Settings, Subscription')
  return (
    <button
      type="button"
      className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      title={`${notice} ${where}`}
      aria-label={`${notice} ${where}`}
      data-testid="claude-subscription-notice"
      onClick={() => {
        openSettingsTarget({ pane: 'subscription', repoId: null })
        openSettingsPage()
      }}
    >
      <CircleAlert className="size-3.5 shrink-0" aria-hidden />
      <span data-composer-label className="whitespace-nowrap">
        {notice} <span className="underline underline-offset-2">{where}</span>
      </span>
    </button>
  )
}
