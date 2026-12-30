import { describe, expect, it } from 'vitest'
import type { BotChatRow } from '../../../shared/bots/bot-chat-row'
import { liveChatsOf } from './assistant-chats'
import { otherPeopleLine, scrubForAssistant } from './assistant-privacy'

const starters = (entries: Record<string, string | null>) => ({
  starterOf: (ids: readonly string[]) =>
    new Map(ids.filter((id) => id in entries).map((id) => [id, entries[id] ?? null]))
})

describe('what the Assistant never reads of other people', () => {
  it('leaves out an item made for a teammate, and counts it', () => {
    const answer = {
      items: [
        { number: 1, title: 'Mine', people: [] },
        {
          number: 2,
          title: 'SECRET-1 the teammate’s offer',
          people: [{ accountId: 'a2', name: 'Ravi' }]
        },
        { number: 3, title: 'Also mine' }
      ]
    }
    const { value, hidden } = scrubForAssistant(answer, starters({}))
    expect(hidden).toBe(1)
    expect(JSON.stringify(value)).not.toContain('SECRET-1')
    expect(JSON.stringify(value)).toContain('Also mine')
    expect(value).toMatchObject({ otherPeople: '1 piece of work of other people, not shown' })
  })

  it('leaves out an item whose record acts for another account', () => {
    const { value } = scrubForAssistant(
      [{ title: 'SECRET-1', actsForAccounts: ['a2'] }, { title: 'ok' }],
      starters({})
    )
    expect(JSON.stringify(value)).not.toContain('SECRET-1')
  })

  it('leaves out a worker a teammate started and a worker Orca cannot find', () => {
    const answer = {
      workers: [
        { dispatchId: 'd-own', title: 'Mine' },
        { dispatchId: 'd-other', title: 'SECRET-1 their worker', progressNote: 'SECRET-1' },
        { dispatchId: 'd-unknown', title: 'SECRET-1 unplaced' },
        { dispatchId: 'd-old', title: 'Old, before stamps' }
      ]
    }
    const { value, hidden } = scrubForAssistant(
      answer,
      starters({ 'd-own': 'owner', 'd-other': 'account:a2', 'd-old': null })
    )
    expect(hidden).toBe(2)
    expect(JSON.stringify(value)).not.toContain('SECRET-1')
    expect(JSON.stringify(value)).toContain('Old, before stamps')
  })

  it('leaves out a teammate’s Home chat, however nested', () => {
    const answer = {
      chats: [
        { id: 'c1', homeOf: 'owner' },
        { id: 'c2', homeOf: { accountId: 'a2' }, lastSaid: 'SECRET-1' }
      ]
    }
    const { value, hidden } = scrubForAssistant(answer, starters({}))
    expect(hidden).toBe(1)
    expect(JSON.stringify(value)).not.toContain('SECRET-1')
  })

  it('a whole answer that is someone else’s is replaced by one sentence', () => {
    const { value } = scrubForAssistant(
      { title: 'SECRET-1', people: [{ accountId: 'a2' }] },
      starters({})
    )
    expect(JSON.stringify(value)).not.toContain('SECRET-1')
    expect(value).toMatchObject({ hidden: expect.stringContaining('someone else') })
  })

  it('what is the owner’s passes untouched', () => {
    const answer = {
      items: [{ number: 1, title: 'Mine', links: [{ kind: 'dispatch', ref: 'd1' }] }]
    }
    expect(scrubForAssistant(answer, starters({})).value).toEqual(answer)
  })

  it('says the count in plain words', () => {
    expect(otherPeopleLine(2)).toBe('2 pieces of work of other people')
  })
})

describe('the chats in the live list', () => {
  const row = (over: Partial<BotChatRow>): BotChatRow => ({
    id: 'c',
    title: 'A chat',
    lastActivityAt: 5,
    lastAsked: 'SECRET-1',
    lastSaid: 'SECRET-1',
    home: false,
    self: false,
    closed: false,
    ...over
  })
  it('shows name, busy, waiting or idle and the time, never message text; counts a teammate’s', () => {
    const { chats, hidden } = liveChatsOf(
      { name: 'Lead Bot' },
      [
        row({ id: 'c1', title: 'Emails' }),
        row({ id: 'c2', title: 'Quiet', lastActivityAt: 9 }),
        row({ id: 'c3', title: 'Asks', lastActivityAt: 7 }),
        row({ id: 'c4', title: 'Theirs', homeOf: { accountId: 'a2' }, home: true }),
        row({ id: 'c5', title: 'Gone', closed: true })
      ],
      (id) => id === 'c1',
      new Set(['c3'])
    )
    expect(chats.map((c) => [c.id, c.state])).toEqual([
      ['c1', 'busy'],
      ['c2', 'idle'],
      ['c3', 'waiting']
    ])
    expect(hidden).toBe(1)
    expect(JSON.stringify(chats)).not.toContain('SECRET-1')
  })
})
