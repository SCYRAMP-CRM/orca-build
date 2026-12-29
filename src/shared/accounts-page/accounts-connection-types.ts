// The connection of the Accounts page to the owner's own database, and the states the page has a screen for. The database is the
// one the owner's records application already uses (schema `sad`): this page reads and writes the same rows with the same key.
// Nothing here carries an address, a login, a password, the key or a value.

export const ACCOUNTS_BASE = '/orca-accounts'

/** What the owner types or chooses the first time. Sent once to POST connection/test or POST connection; never returned by any route. */
export type ConnectionForm = {
  host: string
  port: number
  database: string
  /** The limited login of the records (not an administrator's). */
  user: string
  password: string
  /** The text of the key file `accounts-db.key` (one line). Needed the first time; kept sealed for this Windows user afterwards. */
  keyText?: string
  /** The text of the database's certificate authority file. The certificate is always checked: against this file when given, otherwise against the usual trusted authorities. */
  caPem?: string
  /** Only when the CRM account of the owner here is not the one the records belong to. Normally left empty. */
  personId?: string
}

export type ConnectionProblem = 'unreachable' | 'login_refused' | 'certificate' | 'unavailable'

/** What the page may know about the saved connection. The address, login, password and key are never here. */
export type ConnectionSummary = {
  saved: boolean
  savedAt: string | null
  hasCa: boolean
  hasKey: boolean
  /** The records are looked up for the CRM account of the owner here, unless an id was typed by hand. */
  personIdTyped: boolean
}

export type ConnectionTestAnswer = { ok: true } | { ok: false; problem: ConnectionProblem }
export type PingAnswer = ConnectionTestAnswer & { ms?: number }

/** One screen each. `ready` is the only state with data. */
export type OwnerState =
  | { state: 'no-connection' }
  | { state: 'connection-problem'; problem: ConnectionProblem }
  /** Connected, but the tables of the records are not there (or the login may not read them). Nothing is changed by this page. */
  | { state: 'tables-missing' }
  /** Values are sealed in the database and this computer has no key file yet (or none was given). */
  | { state: 'key-missing' }
  /** The key file does not open the values that are in the database. Nothing was saved. */
  | { state: 'key-mismatch' }
  /** `codebases` is how many codebases the CRM account asking can see; 0 may mean the records belong to another account (type its id). */
  | { state: 'ready'; codebases: number; personIdTyped: boolean }

export type StatusAnswer =
  | ({
      role: 'owner'
      ownerName: string
      giftsOn: boolean
      /** Where another person can open this page (https, with the page's path): the names the server lists for itself, and the one the owner opened it on, if it is one of them. Empty when only this computer's own address is known. */
      giftAddress?: { opened: string | null; known: string[] }
    } & OwnerState)
  | { role: 'guest'; personName: string; expiresAt: string }
  | { role: 'none'; guestSignIn: boolean }

export type KeyLoadBody = { keyText: string }
export type KeyBackupBody = { passphrase: string }
export type KeyBackupAnswer = { fileName: string; file: string }

/** Every failure: an HTTP status and { error, code, message } (error and message are the same plain text). */
export type AccountsErrorCode =
  | 'sign_in_required'
  | 'not_allowed'
  | 'not_found'
  | 'invalid'
  | 'not_connected'
  | 'unreachable'
  | 'login_refused'
  | 'certificate'
  | 'tables_missing'
  | 'needs_update'
  | 'key_missing'
  | 'key_mismatch'
  | 'conflict'
  | 'rate_limited'
  | 'page_off'
  | 'unavailable'

export type AccountsError = {
  error: string
  code: AccountsErrorCode
  message: string
  field?: string
}
