// The Accounts Databases tab: each database it knows about, with a Ping. Pure: the values and the result shape the server and the
// page share. No address of any real database is written in the source: the list is made at run time from what the owner saved.

export type FixedDatabase = {
  key: 'crm' | 'other'
  label: string
  /** The provider's project reference, when there is one to show (empty when none). */
  ref: string
  /** Where it is, in words for the page. A saved address is never sent to the page. */
  host: string
  port: number
  /** The schema the app uses (the records database only). */
  schema: string | null
  /** What a ping checks, in plain words. */
  checks: string
}

export type PingState = 'up' | 'down'

export type PingResult = {
  key: 'crm' | 'other'
  state: PingState
  /** Milliseconds the ping took, or null when it did not reach an answer at all. */
  latencyMs: number | null
  /** What was checked, in plain words. */
  checked: string
  /** Why it is down, in plain words; null when up. */
  reason: string | null
  /** When the ping ran (ISO time). */
  at: string
}

export type DatabasesAnswer = {
  databases: readonly FixedDatabase[]
  /** The last ping per database (null: not pinged since the server started). */
  last: Record<'crm' | 'other', PingResult | null>
}

export const isDatabaseKey = (v: unknown): v is 'crm' | 'other' => v === 'crm' || v === 'other'
