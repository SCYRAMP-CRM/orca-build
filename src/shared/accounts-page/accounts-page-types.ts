// What the owner's Accounts page shows, read by this Orca host from the owner's own database.
// No shape here has room for a password, key or token: only that a password is stored.

export type AccountsListTab = 'email' | 'platforms' | 'codebases'

export type AccountsEmailRow = {
  id: string
  address: string
  note: string | null
  noteHidden: boolean
  recoveryEmail: string | null
  phone: string | null
  usedFor: string[]
  hasPassword: boolean
  authenticator: string | null
  disabled: boolean
  updatedAt: string | null
}

export type AccountsCodebaseLink = { name: string; parts: string[] }

export type AccountsPlatformRow = {
  id: string
  platform: string
  accountType: string | null
  name: string | null
  signInEmail: string | null
  phone: string | null
  contactName: string | null
  note: string | null
  noteHidden: boolean
  passwordStored: boolean
  codebases: AccountsCodebaseLink[]
  disabled: boolean
  updatedAt: string | null
}

export type AccountsDetailRow = {
  name: string
  kind: string | null
  url: string | null
  urlHidden: boolean
  disabled: boolean
}

export type AccountsPlatformLink = {
  platform: string
  name: string | null
  signInEmail: string | null
  parts: string[]
}

export type AccountsCodebaseRow = {
  id: string
  name: string
  repoUrl: string | null
  repoHidden: boolean
  localPath: string | null
  note: string | null
  noteHidden: boolean
  stack: string | null
  owner: string | null
  services: string[]
  /** How many variables the record counts; the values are never read. */
  envCount: number
  details: AccountsDetailRow[]
  platforms: AccountsPlatformLink[]
  disabled: boolean
  updatedAt: string | null
}

export type AccountsRowsByTab = {
  email: AccountsEmailRow
  platforms: AccountsPlatformRow
  codebases: AccountsCodebaseRow
}

export type AccountsProblem = 'not-set-up' | 'login' | 'unreachable' | 'no-tables' | 'needs-update'

export type AccountsListAnswer<Tab extends AccountsListTab = AccountsListTab> =
  | { connected: true; rows: AccountsRowsByTab[Tab][] }
  | { connected: false; problem: AccountsProblem }

export type AccountsDatabase = {
  key: string
  label: string
  address: string
  /** `login`: signs in and runs `select 1`. `reach`: only checks that it answers. */
  check: 'login' | 'reach'
}

export type AccountsPing = {
  key: string
  up: boolean
  latencyMs: number | null
  problem: AccountsProblem | null
  at: string
}

export type AccountsDatabasesAnswer = {
  databases: AccountsDatabase[]
  pings: AccountsPing[]
}

export type AccountsStatus = { configured: boolean }
