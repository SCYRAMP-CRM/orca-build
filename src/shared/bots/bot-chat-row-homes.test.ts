import { describe, expect, it } from 'vitest'
import { botChatRowsWithHomes } from './bot-chat-row-homes'
import type { BotChatRow } from './bot-chat-row'

const row = (id: string, over: Partial<BotChatRow> = {}): BotChatRow => ({
  id,
  title: null,
  lastActivityAt: 0,
  lastAsked: null,
  lastSaid: null,
  home: false,
  self: false,
  closed: false,
  ...over
})

describe('botChatRowsWithHomes', () => {
  it('titles named Homes "Home N (name)" and unnamed ones "Home N" once there are two', () => {
    const rows = botChatRowsWithHomes(
      [row('a', { home: true, title: 'auto name' }), row('b'), row('side', { title: 'Side' })],
      new Map([
        ['a', { ordinal: 1, prefix: '' }],
        ['b', { ordinal: 2, prefix: 'Release prep' }]
      ])
    )
    expect(rows.map((r) => r.title)).toEqual(['Home 1', 'Home 2 (Release prep)', 'Side'])
    expect(rows[2]?.homeDisplay).toBeUndefined()
  })

  it('keeps a lone unnamed Home as it was, and a name always wins', () => {
    const lone = botChatRowsWithHomes(
      [row('a', { home: true })],
      new Map([['a', { ordinal: 1, prefix: '' }]])
    )
    expect(lone[0]?.title).toBeNull()
    const named = botChatRowsWithHomes(
      [row('a', { home: true })],
      new Map([['a', { ordinal: 1, prefix: 'Boss' }]])
    )
    expect(named[0]?.title).toBe('Home 1 (Boss)')
  })

  it('does not count a closed Home toward "two or more"', () => {
    const rows = botChatRowsWithHomes(
      [row('a', { home: true }), row('b', { closed: true })],
      new Map([
        ['a', { ordinal: 1, prefix: '' }],
        ['b', { ordinal: 2, prefix: '' }]
      ])
    )
    expect(rows[0]?.title).toBeNull()
  })
})
