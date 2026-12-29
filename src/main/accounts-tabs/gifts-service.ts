// Giving a setup to a person. The owner gives (a codebase, some of its sets, a person of the organisation, a number of days),
// sees who has what and when it was opened, and takes it back. The person signs in with their own CRM login, sees only this
// setup, read only, and can show, copy or download the values. Every call checks its rules again; nothing is trusted from the page.
// Values are never stored with a gift: they are read from the records database at the moment the person asks to show them.
import { randomUUID } from 'node:crypto'
import {
  GIFT_DEFAULT_DAYS,
  GIFT_MAX_DAYS,
  type GiftBody,
  type GiftRow,
  type MineGift,
  type MineRevealAnswer,
  type MineSummary,
  type PersonRow
} from '../../shared/accounts-page/accounts-gifts-types'
import { AccountsHttpError, invalid } from '../accounts-projects/errors'
import type { AccountsCodebases } from './codebases'
import type { CodebaseTabs } from './codebase-tabs'
import { ENV_NAME } from './gift-names'
import { rowOf, stateOf, type GiftStore, type StoredGift } from './gift-store'

export type GiftOwner = { role: 'owner'; people?: () => Promise<PersonRow[]> }
export type GiftGuest = { role: 'guest'; personId: string; personName: string }
export type GiftActor = GiftOwner | GiftGuest | { role: 'other' } | null

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const uuid = (value: unknown): string => {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new AccountsHttpError('not_found')
  }
  return value.toLowerCase()
}

export type GiftsServiceOptions = {
  store: GiftStore
  tabs: CodebaseTabs
  codebases: AccountsCodebases
  now?: () => number
}

export function createGiftsService(options: GiftsServiceOptions) {
  const { store, tabs, codebases } = options
  const now = options.now ?? ((): number => Date.now())

  const requireOwner = (actor: GiftActor): GiftOwner => {
    if (!actor) {
      throw new AccountsHttpError('sign_in_required')
    }
    if (actor.role !== 'owner') {
      throw new AccountsHttpError('not_allowed')
    }
    return actor
  }
  const requireGuest = (actor: GiftActor): GiftGuest => {
    if (!actor) {
      throw new AccountsHttpError('sign_in_required')
    }
    if (actor.role !== 'guest') {
      throw new AccountsHttpError('not_allowed')
    }
    return actor
  }
  /** The one answer for "not yours", "taken back", "ran out" and "no such thing". */
  const notFound = (): AccountsHttpError => new AccountsHttpError('not_found')
  const goodFor = async (
    guest: GiftGuest,
    giftId: unknown,
    subsetId?: string
  ): Promise<StoredGift> => {
    const gift = await store.get(uuid(giftId))
    if (
      !gift ||
      gift.personId !== guest.personId ||
      stateOf(gift, now()) !== 'active' ||
      (subsetId !== undefined && !gift.subsetIds.includes(subsetId))
    ) {
      throw notFound()
    }
    return gift
  }
  /**
   * The gift looked at once more right before an answer leaves (still there, still this person's, not taken back, not ended, still
   * holding the same sets), so a gift taken back while its values were being read gives nothing.
   */
  const stillGood = async (
    guest: GiftGuest,
    gift: StoredGift,
    subsetIds: readonly string[]
  ): Promise<void> => {
    const latest = await goodFor(guest, gift.id)
    if (subsetIds.some((id) => !latest.subsetIds.includes(id))) {
      throw notFound()
    }
  }

  async function codebaseName(person: string, id: string): Promise<string | null> {
    const list = await codebases.list(person)
    return list.connected ? (list.codebases.find((c) => c.id === id)?.name ?? null) : null
  }

  return {
    // ---- the owner's side -----------------------------------------------------------------------------------------------------------
    async people(actor: GiftActor): Promise<PersonRow[]> {
      const owner = requireOwner(actor)
      if (!owner.people) {
        throw new AccountsHttpError('unavailable', 'The list of people is not available here.')
      }
      return owner.people()
    },
    async list(actor: GiftActor): Promise<GiftRow[]> {
      requireOwner(actor)
      const at = now()
      return (await store.list())
        .map((gift) => rowOf(gift, at))
        .sort((a, b) => b.givenAt.localeCompare(a.givenAt))
    },
    async give(actor: GiftActor, ownerPerson: string, raw: unknown): Promise<GiftRow> {
      const owner = requireOwner(actor)
      const body = (raw ?? {}) as Partial<GiftBody>
      const codebaseId = uuid(body.codebaseId)
      const subsetIds = Array.isArray(body.subsetIds)
        ? [...new Set(body.subsetIds.map((id) => uuid(id)))]
        : []
      if (subsetIds.length < 1 || subsetIds.length > 50) {
        throw invalid('Choose at least one environment set.', 'subsetIds')
      }
      const days = body.days === undefined ? GIFT_DEFAULT_DAYS : Number(body.days)
      if (!Number.isInteger(days) || days < 1 || days > GIFT_MAX_DAYS) {
        throw invalid(`Choose from 1 to ${GIFT_MAX_DAYS} days.`, 'days')
      }
      if (
        typeof body.personId !== 'string' ||
        body.personId.length < 1 ||
        body.personId.length > 128
      ) {
        throw invalid('Choose a person.', 'personId')
      }
      if (!owner.people) {
        throw new AccountsHttpError('unavailable', 'The list of people is not available here.')
      }
      const people = await owner.people()
      const person = people.find((candidate) => candidate.id === body.personId)
      if (!person) {
        throw invalid('That person is not in the organisation.', 'personId')
      }
      // The sets must be live sets of this codebase, as the owner sees them: read with the owner's own person id.
      const read = await tabs.read(ownerPerson, codebaseId)
      const chosen = read.subsets.filter((set) => subsetIds.includes(set.id) && !set.disabled)
      if (chosen.length !== subsetIds.length) {
        throw invalid('One of those sets is not a live set of this codebase.', 'subsetIds')
      }
      const name = await codebaseName(ownerPerson, codebaseId)
      if (!name) {
        throw new AccountsHttpError('not_found')
      }
      const at = now()
      const gift: StoredGift = {
        id: randomUUID(),
        ownerPerson,
        codebaseId,
        codebaseName: name,
        subsetIds: chosen.map((set) => set.id),
        subsetNames: chosen.map((set) => set.name),
        personId: person.id,
        personName: person.name,
        givenAt: new Date(at).toISOString(),
        expiresAt: new Date(at + days * 86_400_000).toISOString(),
        takenBackAt: null,
        firstOpenedAt: null,
        lastOpenedAt: null,
        opens: 0,
        recentOpens: []
      }
      await store.add(gift)
      return rowOf(gift, at)
    },
    async takeBack(actor: GiftActor, giftId: string): Promise<GiftRow> {
      requireOwner(actor)
      const taken = await store.takeBack(uuid(giftId))
      if (!taken) {
        throw notFound()
      }
      return rowOf(taken, now())
    },

    // ---- the gifted person's side (read only; everything is checked again on every call) -----------------------------------------------
    async mineList(actor: GiftActor): Promise<MineSummary[]> {
      const guest = requireGuest(actor)
      const at = now()
      return (await store.list())
        .filter((gift) => gift.personId === guest.personId && stateOf(gift, at) === 'active')
        .map((gift) => ({
          id: gift.id,
          codebaseName: gift.codebaseName,
          setNames: gift.subsetNames,
          expiresAt: gift.expiresAt
        }))
    },
    async mineOpen(actor: GiftActor, giftId: string): Promise<MineGift> {
      const guest = requireGuest(actor)
      const gift = await goodFor(guest, giftId)
      const read = await tabs.read(gift.ownerPerson, gift.codebaseId).catch(() => {
        throw notFound()
      })
      const sets = read.subsets.filter((set) => gift.subsetIds.includes(set.id) && !set.disabled)
      await stillGood(
        guest,
        gift,
        sets.map((set) => set.id)
      )
      await store.recordOpen(gift.id)
      return {
        id: gift.id,
        codebaseName: gift.codebaseName,
        sections: read.sections,
        links: read.links
          .filter((link) => !link.disabled && /^https?:\/\//i.test(link.url))
          .map((link) => ({
            section: link.section,
            label: link.label,
            url: link.url,
            description: link.description
          })),
        // Names only: no value is in this answer, whatever the variable is called.
        sets: sets.map((set) => ({
          id: set.id,
          name: set.name,
          variables: set.vars.map((v) => ({ id: v.id, name: v.name }))
        })),
        expiresAt: gift.expiresAt
      }
    },
    async mineReveal(actor: GiftActor, giftId: string, raw: unknown): Promise<MineRevealAnswer> {
      const guest = requireGuest(actor)
      const body = (raw ?? {}) as { subsetId?: unknown; name?: unknown }
      const subsetId = uuid(body.subsetId)
      const gift = await goodFor(guest, giftId, subsetId)
      if (body.name !== undefined && (typeof body.name !== 'string' || !ENV_NAME.test(body.name))) {
        throw invalid('That is not a variable name.', 'name')
      }
      const read = await tabs.read(gift.ownerPerson, gift.codebaseId).catch(() => {
        throw notFound()
      })
      const set = read.subsets.find((candidate) => candidate.id === subsetId && !candidate.disabled)
      if (!set) {
        throw notFound()
      }
      // The log line names the person who looked (their own id), never the owner's.
      const opened = await tabs.revealSet(gift.ownerPerson, subsetId, {
        by: `guest ${guest.personId.replace(/[^\w.:@-]/g, '_').slice(0, 80)}`
      })
      await stillGood(guest, gift, [subsetId])
      const entries = set.vars
        .filter(
          (v) =>
            (body.name === undefined || v.name === body.name) && opened.values[v.id] !== undefined
        )
        .map((v) => ({ name: v.name, value: opened.values[v.id] }))
      return { entries }
    }
  }
}

export type GiftsService = ReturnType<typeof createGiftsService>
