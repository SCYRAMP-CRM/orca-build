// One connection to the owner's database for one piece of work, with the failures named in words the page knows.
import type { AccountsDatabaseLogin } from '../accounts-page/accounts-page-settings'
import {
  PostgresReadError,
  withPostgres,
  type PostgresSession
} from '../accounts-page/postgres-read-client'
import { brandText } from '../../shared/app-brand/app-brand'
import type { ConnectionForm } from '../../shared/accounts-page/accounts-connection-types'
import { AccountsHttpError } from './errors'

export function loginOf(form: ConnectionForm): AccountsDatabaseLogin {
  return {
    host: form.host,
    port: form.port,
    database: form.database,
    user: form.user,
    password: form.password,
    ...(form.caPem ? { certificateAuthority: form.caPem } : {}),
    verifyCertificate: true,
    requireScram: true
  }
}

/** Words for a failure; the database's own message is never kept (it can quote the address, the login or data). */
export function databaseProblem(error: unknown): AccountsHttpError {
  if (error instanceof AccountsHttpError) {
    return error
  }
  const code = error instanceof PostgresReadError ? error.code : ''
  if (code === 'auth' || code === '28P01' || code === '28000') {
    return new AccountsHttpError('login_refused')
  }
  if (code === 'tls' || code === 'no-tls') {
    return new AccountsHttpError('certificate')
  }
  if (code === 'unreachable' || code === 'closed' || code === 'timeout') {
    return new AccountsHttpError('unreachable')
  }
  if (code === '42P01' || code === '3F000') {
    return new AccountsHttpError('tables_missing')
  }
  if (code === '42P06') {
    return new AccountsHttpError(
      'conflict',
      brandText(
        'A schema named orca_accounts is already in this database and was not made by Orca. Nothing was changed.'
      )
    )
  }
  if (code === '23505') {
    return new AccountsHttpError('conflict')
  }
  if (code === '42501') {
    return new AccountsHttpError(
      'unavailable',
      'The database login is not allowed to do this. It needs the right to create a schema.'
    )
  }
  return new AccountsHttpError('unavailable')
}

export async function withDatabase<T>(
  form: ConnectionForm,
  readOnly: boolean,
  work: (session: PostgresSession) => Promise<T>
): Promise<T> {
  try {
    return await withPostgres(loginOf(form), { readOnly }, work)
  } catch (error) {
    throw databaseProblem(error)
  }
}
