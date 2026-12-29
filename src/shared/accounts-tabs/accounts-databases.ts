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

/** What the owner types to add a second database to the list (kept sealed on the computer; the address is never sent back). */
export type SecondDatabaseBody = {
  name: string
  /** Server name or address, typed once. */
  host: string
  port: number
  /** Optional web address the owner's own browser opens (for a hosted project's own front page). The server never requests it. */
  url?: string
}

export type SecondDatabaseState = {
  saved: boolean
  name: string | null
  port: number | null
  /** The saved web address, for the owner's browser to open as a plain link. Never requested by the server. */
  link: string | null
}

export type DatabasesAnswer = {
  databases: readonly FixedDatabase[]
  /** Whether a second database was added by the owner, and its name and port (never its address). */
  second?: SecondDatabaseState
  /** The last ping per database (null: not pinged since the server started). */
  last: Record<'crm' | 'other', PingResult | null>
}

export const isDatabaseKey = (v: unknown): v is 'crm' | 'other' => v === 'crm' || v === 'other'
