import { describe, expect, it } from 'vitest'
import type { ChatNamesStatus, ListedChatName } from './chat-names-contract'
import { otherComputerChats } from './other-computer-chats'

const NOW = Date.parse('2026-12-17T12:00:00.000Z')
const chat = (
  deviceId: string,
  chatId: string,
  lastActiveAt: string | null,
  computerName = deviceId === 'pc' ? 'DESKTOP' : 'LAPTOP'
): ListedChatName => ({
  deviceId,
  computerName,
  chatId,
  chatName: `Chat ${chatId}`,
  workspaceName: 'Videos',
  lastActiveAt
})
const status = (overrides: Partial<ChatNamesStatus> = {}): ChatNamesStatus => ({
  connected: true,
  thisDeviceId: 'pc',
  thisComputerName: 'DESKTOP',
  lastSentAt: '2026-12-17T11:59:00.000Z',
  problem: null,
  computers: [
    { id: '1', deviceId: 'pc', name: 'DESKTOP', lastSyncAt: '2026-12-17T11:59:30.000Z' },
    { id: '2', deviceId: 'lap', name: 'LAPTOP', lastSyncAt: '2026-12-17T11:58:00.000Z' }
  ],
  chats: [
    chat('pc', 'local', '2026-12-17T11:00:00.000Z'),
    chat('lap', 'old', '2026-12-17T08:00:00.000Z'),
    chat('lap', 'new', '2026-12-17T11:30:00.000Z'),
    chat('lap', 'never', null)
  ],
  addresses: {},
  ...overrides
})

describe('otherComputerChats', () => {
  it('lists only the other computers, newest first, with no time last', () => {
    const { chats } = otherComputerChats({ status: status(), reachable: {}, now: NOW })
    expect(chats.map((c) => c.chatId)).toEqual(['new', 'old', 'never'])
    expect(chats.every((c) => c.computerName === 'LAPTOP')).toBe(true)
  })

  it('opens a chat only when its computer answers at a saved address', () => {
    const base = { addresses: { lap: 'https://lap.example:16788' } }
    const open = otherComputerChats({
      status: status(base),
      reachable: { lap: true },
      now: NOW
    })
    expect(open.chats[0]).toMatchObject({ state: 'open', address: 'https://lap.example:16788' })
    const off = otherComputerChats({ status: status(base), reachable: { lap: false }, now: NOW })
    expect(off.chats.every((c) => c.state === 'offline')).toBe(true)
    const waiting = otherComputerChats({ status: status(base), reachable: {}, now: NOW })
    expect(waiting.chats.every((c) => c.state === 'checking')).toBe(true)
  })

  it('keeps a stopped computer listed, greyed, from the CRM names alone', () => {
    const stale = status({
      computers: [
        { id: '2', deviceId: 'lap', name: 'LAPTOP', lastSyncAt: '2026-12-16T08:00:00.000Z' }
      ]
    })
    const { chats, computers } = otherComputerChats({ status: stale, reachable: {}, now: NOW })
    expect(chats).toHaveLength(3)
    expect(chats.every((c) => c.state === 'offline' && c.address === null)).toBe(true)
    expect(computers).toEqual([expect.objectContaining({ deviceId: 'lap', state: 'offline' })])
  })

  it('says a freshly seen computer without an address is running but unaddressed', () => {
    const { chats } = otherComputerChats({ status: status(), reachable: {}, now: NOW })
    expect(chats.every((c) => c.state === 'no-address')).toBe(true)
  })

  it('does not fall over an older server that sends no addresses, or no chats at all', () => {
    const older = status() as Partial<ChatNamesStatus>
    delete older.addresses
    expect(
      otherComputerChats({ status: older as ChatNamesStatus, reachable: {}, now: NOW }).chats
    ).toHaveLength(3)
    expect(
      otherComputerChats({
        status: status({ chats: [], computers: [] }),
        reachable: {},
        now: NOW
      })
    ).toEqual({ chats: [], computers: [] })
  })

  it('gives the same list whichever computer asks', () => {
    const fromPc = otherComputerChats({ status: status(), reachable: {}, now: NOW })
    const fromLaptop = otherComputerChats({
      status: status({ thisDeviceId: 'lap' }),
      reachable: {},
      now: NOW
    })
    expect(fromPc.chats.map((c) => c.deviceId)).toEqual(['lap', 'lap', 'lap'])
    expect(fromLaptop.chats.map((c) => [c.deviceId, c.chatId])).toEqual([['pc', 'local']])
  })
})
