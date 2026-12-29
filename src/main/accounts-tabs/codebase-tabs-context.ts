import { apiError } from '../accounts-projects/errors'
import type { Checked } from '../../shared/accounts-tabs/codebase-tabs'
import type { DbSource } from './db-source'
import type { Row, Tx } from './sql-facade'

export type CodebaseTabsOptions = {
  source: DbSource
  log?: { warn(message: string): void; info?(message: string): void }
  /** This computer's name as the page shows it. Only a name is ever given to the page. */
  pcName?: () => string
}

export const KEY_MISSING =
  'The key file for the Accounts passwords is not on this computer, so environment variables cannot be saved or read. Nothing was changed.'
export const NO_CODEBASE = 'That codebase is not on the list.'
export const NO_ROW = 'That row is not there any more.'
export const NOT_DISABLED = 'That row is not disabled (it may have been enabled already).'
export const NAME_TAKEN = 'A variable with that name is already in this subset.'
export const SET_NAME_TAKEN = 'A live set has that name: rename or disable it first.'

export const str = (v: unknown) => (typeof v === 'string' ? v : '')
/** A timestamp as ISO text (the driver gives a Date; a fake store may give text). */
export const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : str(v))
export const uuid = (v: unknown): string | null =>
  typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null

/** What the parts of the tabs share: one transaction per call, the key, and the checks every part makes. */
export function createTabsContext(o: CodebaseTabsOptions) {
  /** One transaction for `person`: the database's own rules then decide what they may see or change. */
  const run = <T>(person: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
    o.source.transaction(person, fn, true)
  const runRead = <T>(person: string, fn: (tx: Tx) => Promise<T>): Promise<T> =>
    o.source.transaction(person, fn, false)

  /** This PC's name for the page (a short plain name: no path, no address); null when none is given or it is not a usable name. */
  function pcLabel(): string | null {
    let name: unknown
    try {
      name = o.pcName?.()
    } catch {
      return null
    }
    const t = typeof name === 'string' ? name.trim() : ''
    return t && t.length <= 80 && !/[\\/:]/.test(t) ? t : null
  }

  /** The key, or a plain refusal (values cannot be saved or read without it). */
  async function keyOrRefuse(): Promise<Buffer> {
    const k = await o.source.key()
    if (!k.ok) {
      throw apiError(503, KEY_MISSING)
    }
    return k.key
  }

  function need<T>(c: Checked<T>): T {
    if (!c.ok) {
      throw apiError(400, c.message)
    }
    return c.value
  }

  /** a link's account, from the request: `id` (a platform account's id, or null to clear it) and `sent` (whether the form sent the field at all). */
  function accountChoice(r: Record<string, unknown>): { id: string | null; sent: boolean } {
    if (!('accountId' in r)) {
      return { id: null, sent: false }
    }
    if (r.accountId === null || r.accountId === '' || r.accountId === undefined) {
      return { id: null, sent: true }
    }
    const id = uuid(r.accountId)
    if (!id) {
      throw apiError(400, 'That account id is not valid.')
    }
    return { id, sent: true }
  }

  /** The account must be the owner's own, live platform account (the row-level rule of 0004 limits what can be seen). */
  async function ownedLiveAccount(tx: Tx, id: string): Promise<void> {
    const rows: Row[] =
      await tx`select id from sad.account_platform where id = ${id} and deleted_at is null`
    if (rows.length === 0) {
      throw apiError(400, 'That account is not there any more. Choose it again.')
    }
  }

  async function codebaseOr404(tx: Tx, cb: string) {
    const rows: Row[] = await tx`select id from sad.account_codebase where id = ${cb}`
    if (rows.length === 0) {
      throw apiError(404, NO_CODEBASE)
    }
  }

  return {
    o,
    run,
    runRead,
    pcLabel,
    keyOrRefuse,
    need,
    accountChoice,
    ownedLiveAccount,
    codebaseOr404
  }
}

export type TabsContext = ReturnType<typeof createTabsContext>
