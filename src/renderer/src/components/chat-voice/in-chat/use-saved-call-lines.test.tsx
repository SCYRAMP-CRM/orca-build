// @vitest-environment happy-dom

import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceStore } from '../chat-voice-store'

// Item 358: after the button deletes the saved call text, the lines the page had loaded from the server go at once, not after a reload.
const server = vi.hoisted(() => ({
  lines: [] as ChatVoiceTurn[],
  clearedAt: 0,
  refuse: false,
  reads: 0
}))

vi.mock('@/runtime/native-chat/host-capabilities/structured-agent-session-host-support', () => ({
  structuredAgentSessionHostSupports: vi.fn(async () => true)
}))
vi.mock('@/runtime/native-chat/requests/structured-agent-session-call', () => ({
  callStructuredAgentSession: vi.fn(async (_target: unknown, method: string) => {
    if (method === 'chatVoiceLines.read') {
      server.reads += 1
      return { lines: server.lines.filter((l) => l.at > server.clearedAt), clearedAt: server.clearedAt }
    }
    if (method === 'chatVoiceLines.delete') {
      if (server.refuse) {
        throw new Error('not-shared')
      }
      server.clearedAt = 100
      return { removed: server.lines.length, clearedAt: 100 }
    }
    throw new Error(method)
  })
}))

import { useClearedLinesStore } from './chat-voice-cleared-store'
import { deleteSavedCallText } from './chat-voice-delete-lines-run'
import { useSavedCallLines } from './use-saved-call-lines'

const target = { kind: 'local' } as const
const turn = (who: ChatVoiceTurn['who'], at: number, text: string): ChatVoiceTurn => ({ who, at, text })
const NONE: readonly ChatVoiceTurn[] = []

beforeEach(() => {
  window.localStorage.clear()
  server.lines = [turn('you', 10, 'old you'), turn('voice', 20, 'old voice')]
  server.clearedAt = 0
  server.refuse = false
  server.reads = 0
  useClearedLinesStore.setState({ at: {} })
  useChatVoiceStore.setState({ history: {}, chat: null })
})
afterEach(cleanup)

const open = (kept: readonly ChatVoiceTurn[] = NONE) =>
  renderHook(() => useSavedCallLines(target, 's1', kept, true))

it('shows the lines the server holds, then drops them at once when the delete is confirmed', async () => {
  const view = open()
  await waitFor(() => expect(view.result.current.map((l) => l.text)).toEqual(['old you', 'old voice']))
  useChatVoiceStore.setState({ history: { 'local:s1': [turn('you', 10, 'old you')] } })
  await act(async () => {
    const result = await deleteSavedCallText()
    expect(result.deleted).toContain('local:s1')
  })
  expect(view.result.current).toEqual([])                       // without a second read of the server
  expect(server.reads).toBe(1)
  expect(useChatVoiceStore.getState().history['local:s1'] ?? []).toEqual([])
})

it('keeps the lines that came after the cleared time, and what the page itself holds of them', async () => {
  const later = turn('voice', 150, 'later call line')
  const typedDuringCall = turn('you', 160, 'later words')
  const view = open([later, typedDuringCall])
  await waitFor(() => expect(view.result.current).toHaveLength(4))
  useChatVoiceStore.setState({ history: { 'local:s1': [later, typedDuringCall] } })
  await act(async () => {
    await deleteSavedCallText()
  })
  expect(view.result.current.map((l) => l.text)).toEqual(['later call line', 'later words'])
  expect(useChatVoiceStore.getState().history['local:s1']).toEqual([later, typedDuringCall])
})

it('removes nothing and shows the refusal when the server does not delete', async () => {
  server.refuse = true
  const view = open()
  await waitFor(() => expect(view.result.current).toHaveLength(2))
  useChatVoiceStore.setState({ history: { 'local:s1': [turn('you', 10, 'old you')] } })
  let result: Awaited<ReturnType<typeof deleteSavedCallText>> | undefined
  await act(async () => {
    result = await deleteSavedCallText()
  })
  expect(result?.notDeleted).toEqual(['local:s1'])
  expect(view.result.current.map((l) => l.text)).toEqual(['old you', 'old voice'])
  expect(useChatVoiceStore.getState().history['local:s1']).toHaveLength(1)
})

it('another open page reads the server again when it comes back to the front, and drops the lines then', async () => {
  const view = open()
  await waitFor(() => expect(view.result.current).toHaveLength(2))
  server.clearedAt = 100                                          // deleted on another device
  await act(async () => {
    window.dispatchEvent(new Event('focus'))
  })
  await waitFor(() => expect(view.result.current).toEqual([]))
  expect(server.reads).toBe(2)
})

it('a delete in one chat leaves another chat’s lines alone', async () => {
  const other = renderHook(() => useSavedCallLines(target, 's2', NONE, true))
  const view = open()
  await waitFor(() => expect(view.result.current).toHaveLength(2))
  await act(async () => {
    useChatVoiceStore.setState({ history: { 'local:s1': [turn('you', 10, 'old you')] } })
    await deleteSavedCallText()
  })
  expect(view.result.current).toEqual([])
  expect(useClearedLinesStore.getState().at['local:s2']).toBeUndefined()
  other.unmount()
})
