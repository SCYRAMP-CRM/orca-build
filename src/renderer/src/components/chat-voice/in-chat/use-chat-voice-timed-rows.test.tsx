// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { NativeChatMessageList } from '../../native-chat/NativeChatMessageList'
import type { NativeChatLiveSession } from '../../native-chat/session/terminal/read/native-chat-live-session-contract'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceStore } from '../chat-voice-store'
import { useShowCallStore } from './chat-voice-in-chat-store'

vi.mock('@/lib/window-activity/use-window-active', () => ({
  useWindowActive: (enabled: boolean) => enabled
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const base = Date.parse('2026-12-28T16:00:00Z')
const message = (
  id: string,
  role: NativeChatMessage['role'],
  seconds: number,
  text: string
): NativeChatMessage => ({
  id,
  role,
  source: 'transcript',
  timestamp: base + seconds * 1000,
  blocks: [{ type: 'text', text }]
})
const turn = (
  who: ChatVoiceTurn['who'],
  seconds: number,
  text: string,
  more: Partial<ChatVoiceTurn> = {}
): ChatVoiceTurn => ({
  who,
  text,
  at: base / 1000 + seconds,
  ...more
})

const messages = [
  message('u1', 'user', 10, 'Check the tests.'),
  message('a1', 'assistant', 30, 'The tests pass.'),
  message('u2', 'user', 100, 'Typed by hand.')
]
const turns = [
  turn('you', 8, 'um check the tests'),
  turn('sent', 10, 'Check the tests.', { messageId: 'u1' }),
  turn('voice', 12, 'Passing it on.'),
  turn('voice', 31, 'They pass.'),
  turn('you', 60, 'How long did it take?'),
  turn('voice', 62, 'About a minute.')
]

function list(): React.JSX.Element {
  const session: NativeChatLiveSession = {
    messages,
    agent: 'claude',
    sessionId: 's1',
    status: 'ready',
    readPhase: 'ready',
    hasMore: false,
    loadingEarlier: false,
    olderHistoryGeneration: 0,
    loadEarlier: async () => 'applied'
  }
  return (
    <TooltipProvider>
      <NativeChatMessageList session={session} isWorking={false} expandSignal={false} />
    </TooltipProvider>
  )
}

const rowTexts = (): string[] =>
  [...document.querySelectorAll('[data-chat-voice-row]')].map((row) => row.textContent ?? '')

beforeEach(() => {
  // happy-dom has no layout: the list needs a window to draw its rows in.
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 800, 600)
  )
  useChatVoiceStore.setState({ history: { 'local:s1': turns } })
})

it('stands the spoken lines among the chat’s own rows by time, the request once with its message', () => {
  useShowCallStore.setState({ mode: 'chat' })
  render(list())
  const text = document.body.textContent ?? ''
  // The spoken request and "Passing it on." are not drawn; the chat's message carries the mark.
  expect(rowTexts()).toEqual([
    expect.stringContaining('They pass.'),
    expect.stringContaining('How long did it take?'),
    expect.stringContaining('About a minute.')
  ])
  expect(text.indexOf('Check the tests.')).toBeLessThan(text.indexOf('The tests pass.'))
  expect(text.indexOf('The tests pass.')).toBeLessThan(text.indexOf('They pass.'))
  expect(text.indexOf('They pass.')).toBeLessThan(text.indexOf('How long did it take?'))
  expect(text.indexOf('About a minute.')).toBeLessThan(text.indexOf('Typed by hand.'))
  expect(text.match(/Check the tests\./g)).toHaveLength(1)
  expect(document.querySelectorAll('[data-chat-voice-sent]')).toHaveLength(1)
  expect(document.querySelector('[data-chat-voice-sent]')?.textContent).toContain('You said')
  // Typed messages carry no mark.
  expect(document.querySelectorAll('[data-chat-voice-icon]').length).toBe(4)
})

it('draws nothing of the call in the list while it is shown separately', () => {
  useShowCallStore.setState({ mode: 'separate' })
  render(list())
  expect(rowTexts()).toEqual([])
  expect(document.querySelector('[data-chat-voice-sent]')).toBeNull()
  expect(document.querySelector('[data-chat-voice-icon]')).toBeNull()
})

it('shows no lines of another chat', () => {
  useShowCallStore.setState({ mode: 'chat' })
  useChatVoiceStore.setState({ history: { 'local:other': turns } })
  render(list())
  expect(rowTexts()).toEqual([])
})

it('keeps the mark on a message while the same chat is open in two places and one of them closes', () => {
  useShowCallStore.setState({ mode: 'chat' })
  const both = render(
    <>
      {list()}
      {list()}
    </>
  )
  expect(document.querySelectorAll('[data-chat-voice-sent]')).toHaveLength(2)
  both.rerender(<>{list()}</>)
  expect(document.querySelectorAll('[data-chat-voice-sent]')).toHaveLength(1)
})
