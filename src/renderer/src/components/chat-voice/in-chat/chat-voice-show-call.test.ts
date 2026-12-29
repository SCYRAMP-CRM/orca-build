// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest'
import { OFFER_SEPARATE, resolveShowCall } from './chat-voice-in-chat-store'

// "Show the call" (item 358): a call is always shown in the chat; the separate panel is only a choice that can be brought back.
async function fresh(stored: string | null) {
  vi.resetModules()
  window.localStorage.clear()
  if (stored !== null) {
    window.localStorage.setItem('orca:chat-voice:show-call', stored)
  }
  return (await import('./chat-voice-in-chat-store')).useShowCallStore
}

beforeEach(() => window.localStorage.clear())

it('does not offer the separate panel now', () => {
  expect(OFFER_SEPARATE).toBe(false)
})

it('shows every call in the chat, also on a device that had chosen Separate', async () => {
  expect((await fresh(null)).getState().mode).toBe('chat')
  expect((await fresh('chat')).getState().mode).toBe('chat')
  expect((await fresh('separate')).getState().mode).toBe('chat')
})

it('stays in the chat when Separate is set while it is not offered', async () => {
  const store = await fresh(null)
  store.getState().setMode('separate')
  expect(store.getState().mode).toBe('chat')
})

it('brings the choice back when it is offered: a stored choice is kept, none means the chat', () => {
  expect(resolveShowCall('separate', true)).toBe('separate')
  expect(resolveShowCall('chat', true)).toBe('chat')
  expect(resolveShowCall(null, true)).toBe('chat')
  expect(resolveShowCall('separate', false)).toBe('chat')
})
