// The gifts: who was given which setup (a codebase and some of its environment sets), until when, and when it was opened.
// Kept sealed in Orca's own data folder, never in the owner's database. A gift holds ids and names only, never a value.
import type { GiftRow, GiftState } from '../../shared/accounts-page/accounts-gifts-types'
import type { LocalFiles } from '../accounts-projects/local-files'

export type StoredGift = {
  id: string
  /** The person id the records are asked for when this gift is opened (the owner's, at the time it was given). */
  ownerPerson: string
  codebaseId: string
  codebaseName: string
  subsetIds: string[]
  subsetNames: string[]
  personId: string
  personName: string
  givenAt: string
  expiresAt: string
  takenBackAt: string | null
  firstOpenedAt: string | null
  lastOpenedAt: string | null
  opens: number
  recentOpens: string[]
}

const FILE = 'gift-list'
const MAX_GIFTS = 1000
const MAX_RECENT = 20

export const stateOf = (gift: StoredGift, at: number): GiftState =>
  gift.takenBackAt ? 'taken-back' : Date.parse(gift.expiresAt) <= at ? 'expired' : 'active'

export const rowOf = (gift: StoredGift, at: number): GiftRow => ({
  id: gift.id,
  codebaseId: gift.codebaseId,
  codebaseName: gift.codebaseName,
  setNames: gift.subsetNames,
  personId: gift.personId,
  personName: gift.personName,
  givenAt: gift.givenAt,
  expiresAt: gift.expiresAt,
  state: stateOf(gift, at),
  takenBackAt: gift.takenBackAt,
  firstOpenedAt: gift.firstOpenedAt,
  lastOpenedAt: gift.lastOpenedAt,
  opens: gift.opens,
  recentOpens: gift.recentOpens
})

export function createGiftStore(files: LocalFiles, now: () => number = () => Date.now()) {
  // One change at a time: a read-change-write of the whole list must not overlap another.
  let queue: Promise<unknown> = Promise.resolve()
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work)
    queue = next.catch(() => undefined)
    return next
  }
  const load = async (): Promise<StoredGift[]> => (await files.loadSealed<StoredGift[]>(FILE)) ?? []
  const save = (list: StoredGift[]): Promise<void> => files.saveSealed(FILE, list)

  return {
    list: (): Promise<StoredGift[]> => serial(load),
    get: (id: string): Promise<StoredGift | null> =>
      serial(async () => (await load()).find((gift) => gift.id === id) ?? null),
    add: (gift: StoredGift): Promise<void> =>
      serial(async () => {
        const list = await load()
        // The oldest ended gifts make room; a good gift is never dropped.
        const room =
          list.length >= MAX_GIFTS ? list.filter((g) => stateOf(g, now()) === 'active') : list
        await save([...room, gift])
      }),
    takeBack: (id: string): Promise<StoredGift | null> =>
      serial(async () => {
        const list = await load()
        const found = list.find((gift) => gift.id === id)
        if (!found) {
          return null
        }
        found.takenBackAt ??= new Date(now()).toISOString()
        await save(list)
        return found
      }),
    recordOpen: (id: string): Promise<void> =>
      serial(async () => {
        const list = await load()
        const found = list.find((gift) => gift.id === id)
        if (!found) {
          return
        }
        const at = new Date(now()).toISOString()
        found.firstOpenedAt ??= at
        found.lastOpenedAt = at
        found.opens += 1
        found.recentOpens = [...found.recentOpens, at].slice(-MAX_RECENT)
        await save(list)
      })
  }
}

export type GiftStore = ReturnType<typeof createGiftStore>
