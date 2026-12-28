import { useEffect, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '../../../store/index'
import { AccountsPane } from '../accounts/AccountsPane'
import { getAccountsClaudeSearchEntries } from '../accounts/accounts-claude-search'
import { matchesSettingsSearch } from '../search/settings-search'
import type { AccountsPaneProps } from '../accounts/accounts-pane-types'
import { isConfirmedSignedOut } from '../../status-bar/usage/usage-roster-row-state'
import { ClaudeSourceChoice } from './ClaudeSourceChoice'
import { SubscriptionServiceTab } from './SubscriptionServiceTab'
import { useClaudeSubscriptionOverview } from './use-claude-subscription-overview'
import { getSubscriptionServiceSearchEntries } from './subscription-search'

type SubscriptionTab = 'local' | 'service'

/**
 * The Subscription page: the choice of where Claude chats get their login (Local or CRM), then two tabs: Local (the Claude logins
 * of this computer, the one Claude list) and CRM (what the CRM's subscriptions are and which chat runs where, read only).
 */
export function SubscriptionPane(props: Omit<AccountsPaneProps, 'scope'>): React.JSX.Element {
  const t = useTranslate()
  const { state, refresh, setSource, setPreferred } = useClaudeSubscriptionOverview(
    props.hostScope.target
  )
  const claudeUsage = useAppStore((store) => store.rateLimits.claude)
  const signedOutOfLocal = claudeUsage !== null && isConfirmedSignedOut(claudeUsage)
  const [tab, setTab] = useState<SubscriptionTab>(() =>
    useAppStore.getState().settingsNavigationTarget?.sectionId === 'subscription-service'
      ? 'service'
      : 'local'
  )
  // A search that only the service tab answers opens that tab.
  const query = useAppStore((state) => state.settingsSearchQuery)
  useEffect(() => {
    if (
      query.trim() !== '' &&
      matchesSettingsSearch(query, getSubscriptionServiceSearchEntries()) &&
      !matchesSettingsSearch(query, getAccountsClaudeSearchEntries())
    ) {
      setTab('service')
    }
  }, [query])
  return (
    <>
      <ClaudeSourceChoice
        state={state}
        signedOutOfLocal={signedOutOfLocal}
        onChange={setSource}
        onChoosePreferred={setPreferred}
      />
      <Tabs value={tab} onValueChange={(next) => setTab(next === 'service' ? 'service' : 'local')}>
        <TabsList variant="line" className="h-8">
          <TabsTrigger value="local">{t('settings.subscription.tab.local', 'Local')}</TabsTrigger>
          <TabsTrigger value="service">{t('settings.subscription.tab.service', 'CRM')}</TabsTrigger>
        </TabsList>
        <TabsContent value="local" className="pt-4">
          <AccountsPane {...props} scope="claude" />
        </TabsContent>
        <TabsContent value="service" className="pt-4">
          <SubscriptionServiceTab state={state} onRefresh={refresh} />
        </TabsContent>
      </Tabs>
    </>
  )
}
