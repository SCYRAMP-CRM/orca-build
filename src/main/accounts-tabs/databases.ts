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
import {
  PING_TIMEOUT_MS,
  createSecondDatabase,
  tcpAnswers,
  type SecondDatabase
} from './second-database'
import type { LocalFiles } from '../accounts-projects/local-files'

export type AccountsDatabasesOptions = {
  source: DbSource
  /** The saved port, for the table (the address itself is never shown). */
  port: () => Promise<number>
  now?: () => number
  /** Where the second database is kept sealed. */
  files: LocalFiles
  /** Replaced by tests: the port check of the second database. */
  checks?: { tcp?: typeof tcpAnswers }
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
  const second = createSecondDatabase(o.files)
  const tcp = o.checks?.tcp ?? tcpAnswers
  const last: Record<'crm' | 'other', PingResult | null> = { crm: null, other: null }
  // The login has a small connection limit that the owner's other application shares, and a typed address is only knocked on a few
  // times a minute: pings are slowed down.
  const pings: number[] = []
  const slow = (t0: number): void => {
    while (pings.length > 0 && pings[0] < t0 - 60_000) {
      pings.shift()
    }
    if (pings.length >= 12) {
      throw new AccountsHttpError('rate_limited')
    }
    pings.push(t0)
  }

  const secondRow = (found: SecondDatabase): FixedDatabase => ({
    key: 'crm',
    label: found.name,
    ref: '',
    host: 'saved on this computer',
    port: found.port,
    schema: null,
    checks:
      'The server answers on its port. Reachable only: nothing is signed in to or read, and no web request is sent.'
  })

  async function pingSecond(found: SecondDatabase): Promise<PingResult> {
    const t0 = now()
    const at = new Date(t0).toISOString()
    const base = { key: 'crm' as const, at, checked: secondRow(found).checks }
    try {
      await tcp(found.host, found.port, PING_TIMEOUT_MS)
    } catch {
      return { ...base, state: 'down', latencyMs: now() - t0, reason: 'The port does not answer.' }
    }
    return { ...base, state: 'up', latencyMs: now() - t0, reason: null }
  }

  return {
    async list(): Promise<DatabasesAnswer> {
      const added = await second.load()
      return {
        databases: [{ ...RECORDS, port: await o.port() }, ...(added ? [secondRow(added)] : [])],
        last: { ...last },
        second: await second.state()
      }
    },
    /** Adds or replaces the second database. Nothing is sent to it. */
    async saveSecond(raw: unknown): Promise<DatabasesAnswer> {
      await second.save(raw)
      last.crm = null
      return this.list()
    },
    async forgetSecond(): Promise<DatabasesAnswer> {
      await second.forget()
      last.crm = null
      return this.list()
    },
    async ping(person: string, key: unknown): Promise<PingResult> {
      if (key !== 'other' && key !== 'crm') {
        throw apiError(404, 'There is no such database here.')
      }
      const t0 = now()
      slow(t0)
      let result: PingResult
      if (key === 'crm') {
        const found = await second.load()
        if (!found) {
          throw apiError(404, 'There is no such database here.')
        }
        result = await pingSecond(found)
      } else {
        result = await pingRecords(person, t0)
      }
      last[key] = result
      o.log?.info?.(`accounts database ping: ${key} ${result.state}`)
      return result
    }
  }

  async function pingRecords(person: string, t0: number): Promise<PingResult> {
    const at = new Date(t0).toISOString()
    try {
      await o.source.transaction(
        person,
        async (tx) => {
          await tx`select 1 as ok`
        },
        false
      )
      return {
        key: 'other',
        state: 'up',
        latencyMs: now() - t0,
        checked: RECORDS.checks,
        reason: null,
        at
      }
    } catch (error) {
      const words = error instanceof Error ? error.message : WORDS.unreachable
      return {
        key: 'other',
        state: 'down',
        latencyMs: now() - t0,
        checked: RECORDS.checks,
        reason: words,
        at
      }
    }
  }
}

export type AccountsDatabases = ReturnType<typeof createAccountsDatabases>
