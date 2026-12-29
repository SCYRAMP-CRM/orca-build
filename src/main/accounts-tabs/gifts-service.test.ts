// The gifted person's reads are checked again right before the answer leaves, so a gift taken back (or ended, or changed) while
// the values were being read gives nothing. Fakes only, made-up data.
import { describe, expect, it } from 'vitest'
import type { GiftGuest } from './gifts-service'
import { createGiftsService } from './gifts-service'
import type { StoredGift } from './gift-store'

const VALUE = 'MADEUP-value-5c1d'
const GIFT_ID = '11111111-1111-4111-8111-111111111111'
const SET_ID = '22222222-2222-4222-8222-222222222222'
const VAR_ID = '33333333-3333-4333-8333-333333333333'
const CODEBASE = '44444444-4444-4444-8444-444444444444'
const ann: GiftGuest = { role: 'guest', personId: 'u-ann', personName: 'Ann' }

const newGift = (): StoredGift => ({
  id: GIFT_ID,
  ownerPerson: 'person-1',
  codebaseId: CODEBASE,
  codebaseName: 'Shop',
  subsetIds: [SET_ID],
  subsetNames: ['Backend'],
  personId: 'u-ann',
  personName: 'Ann',
  givenAt: new Date(1_000).toISOString(),
  expiresAt: new Date(10_000_000).toISOString(),
  takenBackAt: null,
  firstOpenedAt: null,
  lastOpenedAt: null,
  opens: 0,
  recentOpens: []
})

function rig(between?: (gift: StoredGift, clock: { at: number }) => void) {
  const gift = newGift()
  const clock = { at: 5_000 }
  const opens: string[] = []
  const reveals: { person: string; set: string; by?: string }[] = []
  const store = {
    get: async (id: string) => (id === gift.id ? structuredClone(gift) : null),
    list: async () => [structuredClone(gift)],
    recordOpen: async (id: string) => void opens.push(id)
  }
  const tabs = {
    read: async () => {
      between?.(gift, clock)
      return {
        sections: {},
        links: [],
        subsets: [
          {
            id: SET_ID,
            name: 'Backend',
            disabled: false,
            vars: [{ id: VAR_ID, name: 'API_TOKEN' }]
          }
        ]
      }
    },
    revealSet: async (person: string, set: string, how?: { by?: string }) => {
      reveals.push({ person, set, by: how?.by })
      between?.(gift, clock)
      return { values: { [VAR_ID]: VALUE }, unreadable: [] }
    }
  }
  const service = createGiftsService({
    store: store as never,
    tabs: tabs as never,
    codebases: {} as never,
    now: () => clock.at
  })
  return { service, opens, reveals, gift, clock }
}

const reveal = (r: ReturnType<typeof rig>) =>
  r.service.mineReveal(ann, GIFT_ID, { subsetId: SET_ID })

describe('a gift taken back while it is being read', () => {
  it('gives the values while it is good, and names the guest for the log', async () => {
    const r = rig()
    expect(await reveal(r)).toEqual({ entries: [{ name: 'API_TOKEN', value: VALUE }] })
    expect(r.reveals).toEqual([{ person: 'person-1', set: SET_ID, by: 'guest u-ann' }])
  })

  it('gives nothing when it is taken back after the check and before the answer', async () => {
    const r = rig((gift) => {
      gift.takenBackAt = new Date(5_001).toISOString()
    })
    const result = await reveal(r).then(
      (answer) => JSON.stringify(answer),
      (error: { code?: string }) => error.code
    )
    expect(result).toBe('not_found')
  })

  it('gives nothing when it runs out in the meantime', async () => {
    const r = rig((_gift, clock) => {
      clock.at = 10_000_001
    })
    expect(await reveal(r).catch((e: { code?: string }) => e.code)).toBe('not_found')
  })

  it('gives nothing when the set is no longer part of it, or it was given to someone else', async () => {
    const dropped = rig((gift) => {
      gift.subsetIds = []
    })
    expect(await reveal(dropped).catch((e: { code?: string }) => e.code)).toBe('not_found')
    const moved = rig((gift) => {
      gift.personId = 'u-bob'
    })
    expect(await reveal(moved).catch((e: { code?: string }) => e.code)).toBe('not_found')
  })

  it('opens nothing and counts no open for a gift taken back while it is read', async () => {
    const r = rig((gift) => {
      gift.takenBackAt = new Date(5_001).toISOString()
    })
    expect(await r.service.mineOpen(ann, GIFT_ID).catch((e: { code?: string }) => e.code)).toBe(
      'not_found'
    )
    expect(r.opens).toEqual([])
  })
})
