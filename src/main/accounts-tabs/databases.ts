// The Accounts Databases tab. The one database this page knows is the records database itself: a ping signs in with the saved login
// and runs `select 1`. No data is read and no address, login or password reaches a result, a log or the page.
import { AccountsHttpError, apiError } from '../accounts-projects/errors'
import type {
  DatabasesAnswer,
  FixedDatabase,
  PingResult
} from '../../shared/accounts-tabs/accounts-databases'
import type { DbSource } from './db-source'
import { WORDS } from './words'

export type AccountsDatabasesOptions = {
  source: DbSource
  /** The saved port, for the table (the address itself is never shown). */
  port: () => Promise<number>
  now?: () => number
  log?: { info?(message: string): void; warn(message: string): void }
}

const RECORDS: Omit<FixedDatabase, 'port'> = {
  key: 'other',
  label: 'Records database',
  ref: '',
  host: 'saved on this computer',
  schema: 'sad',
  checks: 'A real sign-in with the saved login, then select 1. No data is read.'
}

export function createAccountsDatabases(o: AccountsDatabasesOptions) {
  const now = o.now ?? Date.now
  const last: Record<'crm' | 'other', PingResult | null> = { crm: null, other: null }
  // The login has a small connection limit that the owner's other application shares: pings are slowed down.
  const pings: number[] = []
  return {
    async list(): Promise<DatabasesAnswer> {
      return { databases: [{ ...RECORDS, port: await o.port() }], last: { ...last } }
    },
    async ping(person: string, key: unknown): Promise<PingResult> {
      if (key !== 'other') {
        throw apiError(404, 'There is no such database here.')
      }
      const t0 = now()
      while (pings.length > 0 && pings[0] < t0 - 60_000) {
        pings.shift()
      }
      if (pings.length >= 12) {
        throw new AccountsHttpError('rate_limited')
      }
      pings.push(t0)
      const at = new Date(t0).toISOString()
      let result: PingResult
      try {
        await o.source.transaction(
          person,
          async (tx) => {
            await tx`select 1 as ok`
          },
          false
        )
        result = {
          key,
          state: 'up',
          latencyMs: now() - t0,
          checked: RECORDS.checks,
          reason: null,
          at
        }
      } catch (error) {
        const words = error instanceof Error ? error.message : WORDS.unreachable
        result = {
          key,
          state: 'down',
          latencyMs: now() - t0,
          checked: RECORDS.checks,
          reason: words,
          at
        }
      }
      last[key] = result
      o.log?.info?.(`accounts database ping: ${key} ${result.state}`)
      return result
    }
  }
}

export type AccountsDatabases = ReturnType<typeof createAccountsDatabases>
