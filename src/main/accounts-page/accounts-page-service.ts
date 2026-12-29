// Reads the Accounts page's lists and pings its databases. A failure reaches the page and the log as
// a short word only: a database error can quote the host, the login or the data.
import { connect } from 'node:net'
import type {
  AccountsDatabasesAnswer,
  AccountsListAnswer,
  AccountsListTab,
  AccountsPing,
  AccountsProblem,
  AccountsRowsByTab,
  AccountsStatus
} from '../../shared/accounts-page/accounts-page-types'
import { ACCOUNTS_LISTS } from './accounts-page-queries'
import {
  accountsPageConfigured,
  readAccountsDatabaseLogin,
  readAccountsPageSettings,
  type AccountsPageSettings
} from './accounts-page-settings'
import { PostgresReadError, withReadOnlyPostgres } from './postgres-read-client'

/** The key of the database the lists come from; the others are numbered. */
export const ACCOUNTS_OWN_DATABASE = 'records'
const PING_TIMEOUT_MS = 5000

export function accountsProblemOf(error: unknown): AccountsProblem {
  const code = error instanceof PostgresReadError ? error.code : ''
  if (code === 'auth' || code === '28P01' || code === '28000') {
    return 'login'
  }
  if (code === '42501') {
    return 'no-tables'
  }
  // A missing table, column or schema means a migration has not been run, not that it is down.
  return code.startsWith('42') || code === '3F000' ? 'needs-update' : 'unreachable'
}

function reachPort(host: string, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port })
    const done = (ok: boolean): void => {
      socket.destroy()
      if (ok) {
        resolve()
      } else {
        reject(new Error('no answer'))
      }
    }
    socket.setTimeout(PING_TIMEOUT_MS, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

async function reachUrl(url: string): Promise<void> {
  const response = await fetch(url, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) })
  await response.body?.cancel().catch(() => undefined)
  // Without a key a live service answers 401: anything below 500 means it is there.
  if (response.status >= 500) {
    throw new Error('server error')
  }
}

const pings = new Map<string, AccountsPing>()

export function accountsStatus(dataDir: string): AccountsStatus {
  return { configured: accountsPageConfigured(dataDir) }
}

export async function listAccounts<Tab extends AccountsListTab>(
  dataDir: string,
  tab: Tab
): Promise<AccountsListAnswer<Tab>> {
  const settings = await readAccountsPageSettings(dataDir)
  const login = settings && (await readAccountsDatabaseLogin(settings))
  if (!settings || !login) {
    return { connected: false, problem: 'not-set-up' }
  }
  const { sql, row } = ACCOUNTS_LISTS[tab]
  try {
    const found = await withReadOnlyPostgres(login, async (query) => {
      // The database's row security shows a person only their own records.
      await query(`select set_config('app.person_id', $1, true)`, [settings.personId])
      return query(sql)
    })
    const rows = found
      .map((json) => row(JSON.parse(json) as Record<string, unknown>))
      .filter((value): value is AccountsRowsByTab[Tab] => value !== null)
    return { connected: true, rows }
  } catch (error) {
    const problem = accountsProblemOf(error)
    console.warn(
      `[accounts-page] ${tab}: ${problem} (${error instanceof PostgresReadError ? error.code : 'error'})`
    )
    return { connected: false, problem }
  }
}

async function databasesOf(
  settings: AccountsPageSettings | null
): Promise<AccountsDatabasesAnswer['databases']> {
  if (!settings) {
    return []
  }
  const login = await readAccountsDatabaseLogin(settings)
  return [
    ...(login
      ? [
          {
            key: ACCOUNTS_OWN_DATABASE,
            label: 'Records database',
            address: `${login.host}:${login.port}`,
            check: 'login' as const
          }
        ]
      : []),
    ...settings.otherDatabases.map((other, index) => ({
      key: `other-${index}`,
      label: other.label,
      address: `${other.host}:${other.port}`,
      check: 'reach' as const
    }))
  ]
}

export async function listAccountsDatabases(dataDir: string): Promise<AccountsDatabasesAnswer> {
  const databases = await databasesOf(await readAccountsPageSettings(dataDir))
  return {
    databases,
    pings: databases.flatMap((database) => pings.get(database.key) ?? [])
  }
}

/** Pings one configured database. Null for a key that is not configured. */
export async function pingAccountsDatabase(
  dataDir: string,
  key: string
): Promise<AccountsPing | null> {
  const settings = await readAccountsPageSettings(dataDir)
  if (!settings) {
    return null
  }
  let check: () => Promise<unknown>
  if (key === ACCOUNTS_OWN_DATABASE) {
    const login = await readAccountsDatabaseLogin(settings)
    if (!login) {
      return null
    }
    check = () => withReadOnlyPostgres(login, (query) => query('select 1'), PING_TIMEOUT_MS)
  } else {
    const other = settings.otherDatabases.find((_, index) => `other-${index}` === key)
    if (!other) {
      return null
    }
    check = async () => {
      await reachPort(other.host, other.port)
      if (other.url) {
        await reachUrl(other.url)
      }
    }
  }
  const started = Date.now()
  let problem: AccountsProblem | null = null
  try {
    await check()
  } catch (error) {
    problem = accountsProblemOf(error)
  }
  const ping: AccountsPing = {
    key,
    up: problem === null,
    latencyMs: Date.now() - started,
    problem,
    at: new Date().toISOString()
  }
  pings.set(key, ping)
  return ping
}
