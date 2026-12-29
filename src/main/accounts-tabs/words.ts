// Why a call to the records could not be answered, in plain words, and the one place a database failure becomes a reason.
// Only a SQLSTATE code or a word of ours is kept from a failure: the database's own text can quote the address, the login or data.
import { PostgresReadError } from '../accounts-page/postgres-read-client'
import type { NotConnected } from '../../shared/accounts-tabs/email-accounts'

export const WORDS: Record<NotConnected, string> = {
  'not-set-up':
    'The records database is not connected yet. The owner connects it once on the Accounts page.',
  'package-missing': 'The database connector is not available on this computer.',
  login: 'The database refused the login. Check the user and password you typed.',
  unreachable:
    "The database can't be reached right now. The address or port may be wrong, the project may be paused, or the network is down.",
  'no-tables':
    'The tables are not there yet, or this login has no right to read them. The records database must already hold them.',
  'needs-update':
    'The database needs an update: a migration of the records has not been run yet. Nothing was changed.'
}

export const CERTIFICATE_WORDS =
  "The database's certificate was not accepted. Choose the certificate authority file of the database provider on the connection form."

export function reasonOf(error: unknown): {
  reason: NotConnected
  code: string
  certificate: boolean
} {
  const raw = error instanceof PostgresReadError ? error.code : ''
  const code = raw.slice(0, 20) || 'error'
  if (code === 'auth' || code === '28P01' || code === '28000') {
    return { reason: 'login', code, certificate: false }
  }
  if (code === 'tls' || code === 'no-tls') {
    return { reason: 'unreachable', code, certificate: true }
  }
  // A missing table or column means a migration has not been run, not that the database cannot be reached. 42501 is a missing right.
  if (code === '42501') {
    return { reason: 'no-tables', code, certificate: false }
  }
  if (code.startsWith('42') || code === '3F000') {
    return { reason: 'needs-update', code, certificate: false }
  }
  return { reason: 'unreachable', code, certificate: false }
}
