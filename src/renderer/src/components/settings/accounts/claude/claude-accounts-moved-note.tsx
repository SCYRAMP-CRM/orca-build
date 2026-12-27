import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '../../../../store/index'
import type { AccountsPaneScope } from '../accounts-pane-types'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

/** AI Provider Accounts no longer lists Claude: its one list is on the Subscription page, Local tab. */
export function ClaudeAccountsMovedNote({
  accountOwner,
  nativeAccounts
}: {
  accountOwner: RuntimeClientTarget
  nativeAccounts: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)
  return (
    <p className="text-sm text-muted-foreground">
      {t(
        'settings.subscription.claudeMoved',
        'Claude accounts are on the Subscription page, under Local.'
      )}{' '}
      <Button
        type="button"
        variant="link"
        size="sm"
        className="h-auto p-0 align-baseline"
        onClick={() =>
          openSettingsTarget({
            pane: 'subscription',
            repoId: null,
            sectionId: 'accounts-claude',
            hostScope: accountOwner,
            ...(nativeAccounts ? { intent: 'native-accounts' } : {})
          })
        }
      >
        {t('settings.subscription.claudeMovedLink', 'Open Subscription')}
      </Button>
    </p>
  )
}

/** The one line on AI Provider Accounts, shown while nothing is searched for. */
export function renderClaudeAccountsMovedNote(
  scope: AccountsPaneScope,
  searchQuery: string,
  accountOwner: RuntimeClientTarget,
  nativeAccounts: boolean
): React.JSX.Element | null {
  return scope === 'others' && searchQuery.trim() === '' ? (
    <ClaudeAccountsMovedNote
      key="claude-moved"
      accountOwner={accountOwner}
      nativeAccounts={nativeAccounts}
    />
  ) : null
}
