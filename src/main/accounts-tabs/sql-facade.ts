// A tagged template over the Postgres client of this page, so the statements of the Accounts tables can be written as
//   await tx`select id from sad.account_codebase where id = ${id}`
// Every ${value} becomes a bound parameter ($1, $2 ...): a value is never joined into the statement text.
import type { PgRow, PostgresSession } from '../accounts-page/postgres-read-client'

export type Row = PgRow
export type Tx = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>

const arrayLiteral = (items: unknown[]): string =>
  `{${items
    .map((item) =>
      item === null || item === undefined
        ? 'NULL'
        : `"${String(toParam(item)).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
    )
    .join(',')}}`

/** The text a parameter is sent as. null stays NULL. */
export function toParam(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'number' || typeof value === 'bigint') {
    return String(value)
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false'
  }
  if (value instanceof Date) {
    return value.toISOString()
  }
  if (Array.isArray(value)) {
    return arrayLiteral(value)
  }
  return JSON.stringify(value)
}

export function txOver(session: PostgresSession): Tx {
  return (strings, ...values) => {
    let text = strings[0]
    for (let i = 0; i < values.length; i += 1) {
      text += `$${i + 1}${strings[i + 1]}`
    }
    return session.rows(
      text,
      values.map((value) => toParam(value))
    )
  }
}
