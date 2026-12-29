import { useEffect, useState } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type {
  AccountsDatabasesAnswer,
  AccountsListAnswer,
  AccountsListTab,
  AccountsPing,
  AccountsStatus
} from '../../../../shared/accounts-page/accounts-page-types'

async function call<T>(method: string, params?: unknown): Promise<T> {
  if (isWebClientLocation()) {
    const { callRuntimeResult } = await import('../../web/runtime/client/web-runtime-calls')
    return callRuntimeResult<T>(method, params, 30_000)
  }
  const response = await window.api.runtime.call({ method, params })
  if (!response.ok) {
    throw new Error(response.error.message)
  }
  return response.result as T
}

export const readAccountsList = <Tab extends AccountsListTab>(
  tab: Tab
): Promise<AccountsListAnswer<Tab>> => call('accountsPage.list', { tab })

export const readAccountsDatabases = (): Promise<AccountsDatabasesAnswer> =>
  call('accountsPage.databases')

export const pingAccountsDatabase = (key: string): Promise<AccountsPing> =>
  call('accountsPage.ping', { key })

/** Whether this host has the page set up. A host without it, or too old to know, offers nothing. */
export function useAccountsPageOffered(): boolean {
  const [offered, setOffered] = useState(false)
  useEffect(() => {
    let current = true
    call<AccountsStatus>('accountsPage.status')
      .then((status) => current && setOffered(status?.configured === true))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [])
  return offered
}
