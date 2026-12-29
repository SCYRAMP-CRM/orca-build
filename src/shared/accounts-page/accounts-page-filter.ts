import type {
  AccountsCodebaseRow,
  AccountsEmailRow,
  AccountsListTab,
  AccountsPlatformRow,
  AccountsRowsByTab
} from './accounts-page-types'

export type AccountsStateFilter = 'active' | 'disabled' | 'all'

export type AccountsFilter = {
  search: string
  state: AccountsStateFilter
  /** A platform name on the Accounts tab, an owner on the Codebases tab; empty for all. */
  group: string
}

export const NO_ACCOUNTS_FILTER: AccountsFilter = { search: '', state: 'active', group: '' }

const SEARCHED: {
  [Tab in AccountsListTab]: (row: AccountsRowsByTab[Tab]) => (string | null)[]
} = {
  email: (row: AccountsEmailRow) => [
    row.address,
    row.recoveryEmail,
    row.phone,
    row.note,
    ...row.usedFor
  ],
  platforms: (row: AccountsPlatformRow) => [
    row.platform,
    row.accountType,
    row.name,
    row.signInEmail,
    row.phone,
    row.contactName,
    row.note,
    ...row.codebases.map((codebase) => codebase.name)
  ],
  codebases: (row: AccountsCodebaseRow) => [
    row.name,
    row.repoUrl,
    row.localPath,
    row.note,
    row.stack,
    row.owner,
    ...row.services
  ]
}

export function accountsRowGroup<Tab extends AccountsListTab>(
  tab: Tab,
  row: AccountsRowsByTab[Tab]
): string | null {
  if (tab === 'platforms') {
    return (row as AccountsPlatformRow).platform
  }
  return tab === 'codebases' ? (row as AccountsCodebaseRow).owner : null
}

export function filterAccountsRows<Tab extends AccountsListTab>(
  tab: Tab,
  rows: readonly AccountsRowsByTab[Tab][],
  filter: AccountsFilter
): AccountsRowsByTab[Tab][] {
  const needle = filter.search.trim().toLowerCase()
  return rows.filter((row) => {
    if (filter.state !== 'all' && row.disabled !== (filter.state === 'disabled')) {
      return false
    }
    if (filter.group && accountsRowGroup(tab, row) !== filter.group) {
      return false
    }
    return !needle || SEARCHED[tab](row).some((value) => value?.toLowerCase().includes(needle))
  })
}

export function accountsGroupChoices<Tab extends AccountsListTab>(
  tab: Tab,
  rows: readonly AccountsRowsByTab[Tab][]
): string[] {
  const groups = new Set<string>()
  for (const row of rows) {
    const group = accountsRowGroup(tab, row)
    if (group) {
      groups.add(group)
    }
  }
  return [...groups].sort((a, b) => a.localeCompare(b))
}
