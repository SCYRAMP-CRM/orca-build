import { describe, expect, it } from 'vitest'
import { homeChatTitle, homeTabTitle } from './bot-home-chat-title'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'

const chat = (over: Record<string, unknown>): BotChatTreeChat =>
  ({
    chatId: 'c',
    title: 'Home Chat',
    origin: 'home',
    live: 'idle',
    lastActiveAt: 0,
    unread: false,
    closed: false,
    running: [],
    runningTotal: 0,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0,
    ...over
  }) as BotChatTreeChat

const agentHome = (ordinal: number) => ({ role: 'home', ordinal, main: ordinal === 1 })

describe('homeChatTitle', () => {
  it('numbers unnamed Homes and appends the name of named ones', () => {
    expect(homeChatTitle(chat({ agentChat: agentHome(1) }))).toBe('Home 1')
    expect(
      homeChatTitle(chat({ agentChat: agentHome(2), homeDisplay: { ordinal: 2, prefix: 'Boss' } }))
    ).toBe('Home 2 (Boss)')
  })

  it('leaves a lone legacy Home and every other chat to its plain title', () => {
    expect(homeChatTitle(chat({}))).toBeNull()
    expect(homeChatTitle(chat({ origin: 'side', title: 'Fix' }))).toBeNull()
  })
})

describe('homeTabTitle', () => {
  it('finds the Home by its live session and skips closed ones', () => {
    const homes = [
      chat({ chatId: 'a', agentChat: agentHome(1), liveSessionId: 'a2' }),
      chat({ chatId: 'b', agentChat: agentHome(2), closed: true })
    ]
    expect(homeTabTitle(homes, 'a2')).toBe('Home 1')
    expect(homeTabTitle(homes, 'b')).toBeNull()
    expect(homeTabTitle(homes, 'zzz')).toBeNull()
  })
})
