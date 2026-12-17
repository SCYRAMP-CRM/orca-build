// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { OtherComputerChatsModel } from './use-other-computer-chats'

const model: { current: OtherComputerChatsModel } = {
  current: { ready: true, connected: true, chats: [], computers: [], saveAddress: vi.fn() }
}
vi.mock('./use-other-computer-chats', () => ({ useOtherComputerChats: () => model.current }))
vi.mock('@/app-shell/platform/web-client-location', () => ({ isWebClientLocation: () => true }))

import { OtherComputersChats } from './OtherComputersChats'

const chat = (
  chatId: string,
  state: 'open' | 'offline' | 'no-address' | 'checking',
  address: string | null
) => ({
  key: `lap:${chatId}`,
  chatId,
  chatName: `Chat ${chatId}`,
  workspaceName: 'Videos',
  deviceId: 'lap',
  computerName: 'LAPTOP',
  lastActiveAt: '2026-12-17T08:00:00.000Z',
  state,
  address
})

beforeEach(() => {
  model.current = { ready: true, connected: true, chats: [], computers: [], saveAddress: vi.fn() }
})
afterEach(cleanup)

it('shows nothing before this server has answered', () => {
  model.current = { ...model.current, ready: false }
  const { container } = render(<OtherComputersChats />)
  expect(container.innerHTML).toBe('')
})

it('tags each chat with its computer and links a reachable one to that computer’s Orca', () => {
  model.current = {
    ...model.current,
    chats: [chat('a', 'open', 'https://lap.ts.net:16788')],
    computers: [
      {
        deviceId: 'lap',
        computerName: 'LAPTOP',
        address: 'https://lap.ts.net:16788',
        state: 'open',
        lastSyncAt: null
      }
    ]
  }
  render(<OtherComputersChats />)
  const row = document.querySelector('[data-other-computer-chat]') as HTMLAnchorElement
  expect(row.tagName).toBe('A')
  expect(row.href).toBe('https://lap.ts.net:16788/orca?openChat=a')
  expect(row.target).toBe('_blank')
  expect(within(row).getByText('LAPTOP')).toBeTruthy()
})

it('greys an offline computer’s chat, says when it was last active, and cannot be opened', () => {
  model.current = { ...model.current, chats: [chat('a', 'offline', 'https://lap.ts.net:16788')] }
  render(<OtherComputersChats />)
  const row = document.querySelector('[data-other-computer-chat]') as HTMLElement
  expect(row.tagName).toBe('DIV')
  expect(row.getAttribute('aria-disabled')).toBe('true')
  expect(row.className).toContain('opacity-50')
  expect(row.textContent).toMatch(/Offline, last active/)
  expect(row.getAttribute('href')).toBeNull()
})

it('asks to connect when this computer has no code, and links to the All chats page', () => {
  model.current = { ...model.current, connected: false }
  render(<OtherComputersChats />)
  expect(screen.getByText(/Connect this computer to see the chats/)).toBeTruthy()
  expect(
    (screen.getByText('Connect or disconnect a computer') as HTMLAnchorElement).href
  ).toContain('page=chats')
})

it('saves an address typed for a computer', async () => {
  const saveAddress = vi.fn().mockResolvedValue(true)
  model.current = {
    ...model.current,
    saveAddress,
    chats: [chat('a', 'no-address', null)],
    computers: [
      {
        deviceId: 'lap',
        computerName: 'LAPTOP',
        address: null,
        state: 'no-address',
        lastSyncAt: null
      }
    ]
  }
  render(<OtherComputersChats />)
  fireEvent.click(screen.getByRole('button', { name: 'Address' }))
  fireEvent.change(screen.getByLabelText('Address of LAPTOP'), {
    target: { value: 'https://lap.ts.net:16788' }
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save address' }))
  expect(saveAddress).toHaveBeenCalledWith('lap', 'https://lap.ts.net:16788')
})
