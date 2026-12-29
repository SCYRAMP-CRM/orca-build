// Giving a setup (a codebase and some of its environment sets) to a person of the organisation for some days. Types only.
// A gift holds ids and names, never a value: a value is read from the records database at the moment the person asks to show it.

export const GIFT_DEFAULT_DAYS = 7
export const GIFT_MAX_DAYS = 90

export type PersonRow = { id: string; name: string; email: string | null }

/** What the owner chooses: one codebase, some of its live environment sets, one person, and how many days (default 7). */
export type GiftBody = { codebaseId: string; subsetIds: string[]; personId: string; days?: number }

export type GiftState = 'active' | 'expired' | 'taken-back'

/** One line of the owner's list: who has what, until when, and when it was opened. */
export type GiftRow = {
  id: string
  codebaseId: string
  codebaseName: string
  setNames: string[]
  personId: string
  personName: string
  givenAt: string
  expiresAt: string
  state: GiftState
  takenBackAt: string | null
  firstOpenedAt: string | null
  lastOpenedAt: string | null
  opens: number
  /** The most recent opens, newest last (at most 20). */
  recentOpens: string[]
}

export type MineSection = 'be' | 'fe' | 'deployment' | 'database'

/** What the person sees when they open a gift: the codebase's notes and links and the NAMES of the given sets' variables. */
export type MineGift = {
  id: string
  codebaseName: string
  sections: Record<MineSection, string>
  links: { section: MineSection; label: string; url: string; description: string }[]
  sets: { id: string; name: string; variables: { id: string; name: string }[] }[]
  expiresAt: string
}

/** The person's list: a short line per good gift, nothing more. */
export type MineSummary = {
  id: string
  codebaseName: string
  setNames: string[]
  expiresAt: string
}

export type MineRevealBody = { subsetId: string; name?: string }
export type MineRevealAnswer = { entries: { name: string; value: string }[] }
export type GuestSignInBody = { username: string; password: string }
export type GuestSignInAnswer = { ok: true; personName: string; expiresAt: string }
