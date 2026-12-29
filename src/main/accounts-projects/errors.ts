import type { AccountsErrorCode } from '../../shared/accounts-page/accounts-connection-types'

const STATUS: Record<AccountsErrorCode, number> = {
  sign_in_required: 401,
  not_allowed: 403,
  not_found: 404,
  invalid: 400,
  not_connected: 409,
  unreachable: 503,
  login_refused: 503,
  certificate: 503,
  tables_missing: 409,
  needs_update: 409,
  key_missing: 409,
  key_mismatch: 409,
  conflict: 409,
  rate_limited: 429,
  page_off: 503,
  unavailable: 503
}

const TEXT: Record<AccountsErrorCode, string> = {
  sign_in_required: 'Sign in first.',
  not_allowed: 'This is not available to you.',
  not_found: 'There is no such thing here.',
  invalid: 'Something in the request is not right.',
  not_connected: 'No database is connected yet.',
  unreachable: 'The database did not answer. Check the address and that it is running.',
  login_refused: 'The database refused the user or password.',
  certificate: "The database's certificate was not accepted. Add its certificate authority file.",
  tables_missing: 'The tables are not made yet.',
  needs_update: 'The tables are not what this version expects.',
  key_missing: 'This computer has no key for this database. Restore the key from a backup.',
  key_mismatch: 'The key on this computer does not open this database.',
  conflict: 'That name is already used.',
  rate_limited: 'Too many tries. Wait a little.',
  page_off: 'The Accounts page is not installed here.',
  unavailable: 'The Accounts page cannot answer right now.'
}

/** A failure the page may be told about. The message is fixed text (or text we wrote); it never quotes a value, an address or the database's own words. */
export class AccountsHttpError extends Error {
  readonly status: number
  constructor(
    readonly code: AccountsErrorCode,
    message?: string,
    readonly field?: string,
    status?: number
  ) {
    super(message ?? TEXT[code])
    this.status = status ?? STATUS[code]
  }
}

export const invalid = (message: string, field?: string): AccountsHttpError =>
  new AccountsHttpError('invalid', message, field)

const CODE_OF_STATUS: Record<number, AccountsErrorCode> = {
  400: 'invalid',
  401: 'sign_in_required',
  403: 'not_allowed',
  404: 'not_found',
  409: 'conflict'
}

/** A failure with an HTTP status and a plain sentence, as the records' own modules raise them. */
export const apiError = (status: number, message: string): AccountsHttpError =>
  new AccountsHttpError(CODE_OF_STATUS[status] ?? 'unavailable', message, undefined, status)
