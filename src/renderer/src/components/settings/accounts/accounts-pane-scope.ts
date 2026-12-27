import { matchesSettingsSearch } from '../search/settings-search'
import { getAccountsClaudeSearchEntries } from './accounts-claude-search'
import { getAccountsCodexSearchEntries } from './accounts-search'
import type { AccountsPaneScope } from './accounts-pane-types'

/** Which of the two sections the pane lists the scope shares: Claude's for the Subscription page, Codex's for AI Provider Accounts. */
export function accountsScopeSections(
  scope: AccountsPaneScope,
  searchQuery: string
): { claudeSectionShown: boolean; codexSectionShown: boolean } {
  return {
    claudeSectionShown:
      scope !== 'others' && matchesSettingsSearch(searchQuery, getAccountsClaudeSearchEntries()),
    codexSectionShown:
      scope !== 'claude' && matchesSettingsSearch(searchQuery, getAccountsCodexSearchEntries())
  }
}
