import { createContext } from 'react'
import type { PlatformAccountRow } from '../../../../shared/accounts-tabs/platform-accounts'

export interface LinkAccounts {
  /** The platform accounts (null while they load). */
  accounts: PlatformAccountRow[] | null
  /** Opens the Add account form for the picker with this key. */
  addAccount: (key: string) => void
  /** A picker registers the function that takes the new account's id (returns the cleanup). */
  register: (key: string, fn: (id: string) => void) => () => void
}

export const LinkAccountsContext = createContext<LinkAccounts>({
  accounts: null,
  addAccount: () => {},
  register: () => () => {}
})
