// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({
  locate: vi.fn(),
  reveal: vi.fn(() => true),
  show: vi.fn(() => false),
  listeners: new Set<() => void>()
}))
vi.mock('@/web/routes/web-chat-names-client', () => ({ locateChatNamesChat: calls.locate }))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace: calls.reveal
}))
vi.mock('@/lib/agent-session/structured-agent-session-tab-activation', () => ({
  activateStructuredAgentSessionById: calls.show
}))
vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => ({ startupWorktreeRefreshCompleted: true, unifiedTabsByWorktree: {} }),
    subscribe: (listener: () => void) => {
      calls.listeners.add(listener)
      return () => calls.listeners.delete(listener)
    }
  }
}))

import { chatIdFromLocation, useOpenChatFromLink } from './open-chat-from-link'

const id = '3f2b8a52-9c1e-4d3a-8b7e-1a2b3c4d5e6f'

it('takes an Orca session id from the link and nothing else', () => {
  expect(chatIdFromLocation(`?openChat=${id}`)).toBe(id)
  expect(chatIdFromLocation(`?x=1&openChat=${id}`)).toBe(id)
  expect(chatIdFromLocation('')).toBeNull()
  expect(chatIdFromLocation('?openChat=')).toBeNull()
  expect(chatIdFromLocation('?openChat=../../etc/passwd')).toBeNull()
  expect(chatIdFromLocation('?openChat=term_1234')).toBeNull()
})

it('waits until this page has the workspace, then opens it and the chat’s own tab', async () => {
  calls.locate.mockResolvedValue({ workspaceId: 'repo::here', sessionId: 'session-1' })
  calls.reveal.mockReturnValue(false)
  window.history.replaceState(null, '', `/orca?openChat=${id}`)
  renderHook(() => useOpenChatFromLink())
  await waitFor(() => expect(calls.listeners.size).toBe(1))
  expect(calls.show).not.toHaveBeenCalled()
  const changeState = (): void => {
    for (const listener of calls.listeners) {
      listener()
    }
  }

  calls.reveal.mockReturnValue(true)
  changeState()
  expect(calls.reveal).toHaveBeenLastCalledWith('repo::here')
  expect(calls.listeners.size).toBe(1)

  calls.show.mockReturnValue(true)
  changeState()
  expect(calls.show).toHaveBeenLastCalledWith({ worktreeId: 'repo::here', sessionId: 'session-1' })
  expect(calls.listeners.size).toBe(0)
  expect(window.location.search).toBe('')
})
