import type { Row } from './store.ts'

/** What the engine reads out of a record of the CRM, so that sums never need the whole record. */
export type Measures = {
  title: string
  text: string
  day: string | null
  cents: number | null
  flow: string | null
  unit: string | null
  off: number
}

const TITLES = [
  'name',
  'title',
  'full_name',
  'invoice_number',
  'number',
  'counterparty',
  'subject',
  'description',
  'email'
]
const DAYS = [
  'occurred_on',
  'issued_on',
  'issue_date',
  'invoice_date',
  'entry_date',
  'date',
  'due_date',
  'created_at'
]
const AMOUNTS = ['amount', 'total', 'total_amount', 'grand_total', 'value', 'price']
const UNIT_USUAL = 'INR'

const first = (record: Row, names: string[]): string | null => {
  for (const name of names) {
    const value = record[name]
    if (value !== null && value !== undefined && value !== '' && typeof value !== 'object') {
      return String(value)
    }
  }
  return null
}

/** Money as whole hundredths, read from the digits, so no sum ever drifts. */
export function toCents(value: unknown): number | null {
  const found = /^\s*(-?)(\d+)(?:\.(\d{1,}))?\s*$/.exec(String(value ?? ''))
  if (!found) {
    return null
  }
  const part = (found[3] ?? '').padEnd(3, '0')
  const cents = Number(found[2]) * 100 + Number(part.slice(0, 2)) + (Number(part[2]) >= 5 ? 1 : 0)
  return found[1] === '-' ? -cents : cents
}

export function measure(type: string, record: Row, title?: string, text?: string): Measures {
  const amount = first(record, AMOUNTS)
  const cents = toCents(amount)
  const day = first(record, DAYS)?.slice(0, 10) ?? null
  const flow = record.kind ?? record.direction ?? record.flow ?? record.status ?? null
  return {
    title: (title || first(record, TITLES) || `${type} ${record.id ?? ''}`).trim().slice(0, 300),
    text: (text || plain(record)).slice(0, 20_000),
    day: day && /^\d{4}-\d\d-\d\d$/.test(day) ? day : null,
    cents,
    flow: flow === null || typeof flow === 'object' ? null : String(flow),
    unit: cents === null ? null : String(record.currency ?? UNIT_USUAL),
    off: record.is_disabled || record.is_archived || record.deleted_at || record.disabled_at ? 1 : 0
  }
}

const SKIP = /(^id$|_id$|_at$|_by$|^is_|_key$|_url$)/

function plain(record: Row): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(record)) {
    if (value === null || value === '' || SKIP.test(key)) {
      continue
    }
    parts.push(
      `${key.replace(/_/g, ' ')}: ${typeof value === 'object' ? JSON.stringify(value) : value}`
    )
  }
  return parts.join('\n')
}
