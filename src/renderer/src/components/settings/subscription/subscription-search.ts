import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { getAccountsClaudeSearchEntries } from '../accounts/accounts-claude-search'
import type { SettingsSearchEntry } from '../search/settings-search'

/** The Subscription page: Claude's logins on this computer (Local) and the team service (Subscription service). */
export const getSubscriptionServiceSearchEntries = createLocalizedCatalog(
  (): SettingsSearchEntry[] => [
    {
      title: translate('settings.subscription.search.serviceTitle', 'CRM'),
      description: translate(
        'settings.subscription.search.serviceDescription',
        "The CRM's Claude subscriptions: your access, how much each one is used, and which of your chats runs on which. Where Claude chats get their login is the choice at the top."
      ),
      keywords: [
        translate('settings.subscription.search.keyword.service', 'Subscription service'),
        translate('settings.subscription.search.keyword.subscription', 'subscription'),
        translate('settings.subscription.search.keyword.team', 'team'),
        translate('settings.subscription.search.keyword.claude', 'claude'),
        translate('settings.subscription.search.keyword.usage', 'usage'),
        translate('settings.subscription.search.keyword.limit', 'limit'),
        translate('settings.subscription.search.keyword.crm', 'crm'),
        translate('settings.subscription.search.keyword.allowed', 'allowed')
      ]
    }
  ]
)

export const getSubscriptionPaneSearchEntries = createLocalizedCatalog(
  (): SettingsSearchEntry[] => [
    ...getAccountsClaudeSearchEntries(),
    ...getSubscriptionServiceSearchEntries()
  ]
)
