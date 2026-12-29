import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  accountsGroupChoices,
  filterAccountsRows,
  NO_ACCOUNTS_FILTER,
  type AccountsStateFilter
} from '../../../../shared/accounts-page/accounts-page-filter'
import type {
  AccountsListTab,
  AccountsProblem,
  AccountsRowsByTab
} from '../../../../shared/accounts-page/accounts-page-types'
import { AccountsTable } from './AccountsTable'
import { accountsColumns } from './accounts-page-columns'
import { readAccountsList } from './accounts-page-client'

export function accountsProblemWords(problem: AccountsProblem, t: Translate): string {
  switch (problem) {
    case 'not-set-up':
      return t(
        'accountsPage.problem.notSetUp',
        'This computer is not connected to the records yet: its settings or connection files are missing or wrong.'
      )
    case 'login':
      return t('accountsPage.problem.login', 'The database refused the login.')
    case 'no-tables':
      return t('accountsPage.problem.noTables', 'This login has no right to read these records.')
    case 'needs-update':
      return t('accountsPage.problem.needsUpdate', 'The database needs an update first.')
    case 'unreachable':
      return t('accountsPage.problem.unreachable', "The database can't be reached right now.")
  }
}

type State<Tab extends AccountsListTab> =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; rows: AccountsRowsByTab[Tab][] }

export function AccountsList({ tab }: { tab: AccountsListTab }): React.JSX.Element {
  const t = useTranslate()
  const [state, setState] = useState<State<AccountsListTab>>({ kind: 'loading' })
  const [filter, setFilter] = useState(NO_ACCOUNTS_FILTER)
  const [reads, setReads] = useState(0)

  const reload = useCallback(() => {
    setState({ kind: 'loading' })
    setReads((count) => count + 1)
  }, [])

  useEffect(() => {
    let current = true
    readAccountsList(tab)
      .then((answer) => {
        if (current) {
          setState(
            answer.connected
              ? { kind: 'ready', rows: answer.rows }
              : { kind: 'failed', message: accountsProblemWords(answer.problem, t) }
          )
        }
      })
      .catch((error: unknown) => {
        if (current) {
          setState({
            kind: 'failed',
            message: error instanceof Error ? error.message : String(error)
          })
        }
      })
    return () => {
      current = false
    }
    // Only a new read asks the database again; a language change must not.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, reads])

  if (state.kind === 'loading') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('accountsPage.loading', 'Loading…')}
      </p>
    )
  }
  if (state.kind === 'failed') {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border p-4">
        <p role="alert" className="text-sm">
          {state.message}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={reload}>
          {t('accountsPage.tryAgain', 'Try again')}
        </Button>
      </div>
    )
  }

  const shown = filterAccountsRows(tab, state.rows, filter)
  const groups = accountsGroupChoices(tab, state.rows)
  const states: [AccountsStateFilter, string][] = [
    [
      'active',
      tab === 'codebases' ? t('accountsPage.live', 'Live') : t('accountsPage.active', 'Active')
    ],
    [
      'disabled',
      tab === 'codebases'
        ? t('accountsPage.retired', 'Retired')
        : t('accountsPage.disabled', 'Disabled')
    ],
    ['all', t('accountsPage.all', 'All')]
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="pl-8"
            aria-label={t('accountsPage.search', 'Search')}
            placeholder={t('accountsPage.search', 'Search')}
            value={filter.search}
            onChange={(event) => setFilter({ ...filter, search: event.target.value })}
          />
        </div>
        {groups.length > 0 ? (
          <select
            aria-label={
              tab === 'platforms'
                ? t('accountsPage.platform', 'Platform')
                : t('accountsPage.owner', 'Owner')
            }
            className="h-9 rounded-md border border-input bg-card px-2 text-sm"
            value={filter.group}
            onChange={(event) => setFilter({ ...filter, group: event.target.value })}
          >
            <option value="">
              {tab === 'platforms'
                ? t('accountsPage.allPlatforms', 'All platforms')
                : t('accountsPage.allOwners', 'All owners')}
            </option>
            {groups.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        ) : null}
        <div role="group" aria-label={t('accountsPage.status', 'Status')} className="flex gap-1">
          {states.map(([value, label]) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={filter.state === value ? 'secondary' : 'ghost'}
              aria-pressed={filter.state === value}
              onClick={() => setFilter({ ...filter, state: value })}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={t('accountsPage.refresh', 'Read the list again')}
          onClick={reload}
        >
          <RefreshCw aria-hidden />
        </Button>
      </div>
      <p role="status" className="text-xs text-muted-foreground">
        {t('accountsPage.showing', 'Showing {{shown}} of {{total}}', {
          shown: shown.length,
          total: state.rows.length
        })}
      </p>
      {shown.length > 0 ? (
        <AccountsTable
          label={t('accountsPage.title', 'Accounts')}
          rows={shown}
          columns={accountsColumns(tab, t)}
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          {t('accountsPage.nothing', 'Nothing matches.')}
        </p>
      )}
    </div>
  )
}
