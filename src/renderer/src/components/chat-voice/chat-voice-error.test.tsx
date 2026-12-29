// @vitest-environment happy-dom
// An error is a state of its own, and the page never shows "Thinking" without end.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatVoiceError } from './ChatVoiceError'
import { chatVoiceStatus } from './chat-voice-status'
import { STUCK_AFTER_MS, watchThinking } from './chat-voice-stuck'
import { useChatVoiceStore } from './chat-voice-store'
import type { ChatVoicePanelData } from './chat-voice-memory'

const panel = (patch: Partial<ChatVoicePanelData>): ChatVoicePanelData => ({
  status: 'ready',
  tasks: [],
  records: [],
  lines: [],
  cancel: false,
  asked: null,
  waitingToSay: 0,
  notesOff: false,
  ...patch
})
const broken = {
  code: 'empty',
  say: 'Claude gave an empty answer twice.',
  next: 'stopped' as const,
  retry: true
}
const live = (panelStatus: string) => chatVoiceStatus({ phase: 'live', muted: false, panelStatus })

beforeEach(() => {
  vi.useFakeTimers()
  useChatVoiceStore.setState({ phase: 'live', paused: false, muted: false, panel: null })
})
afterEach(() => {
  cleanup()
  watchThinking(null, () => {})
  vi.useRealTimers()
})

describe('errors and long work in a call', () => {
  it('error and working are states of their own, not thinking', () => {
    expect(live('error')).toBe('error')
    expect(live('working')).toBe('working')
  })

  it('says what is wrong and what happens next, and offers Try again', () => {
    const sent: string[] = []
    useChatVoiceStore.setState({ panel: panel({ status: 'error', error: broken }) })
    useChatVoiceStore.setState({ tryAgain: () => sent.push('try_again') })
    render(<ChatVoiceError />)
    expect(screen.getByRole('alert').textContent).toContain(broken.say)
    expect(screen.getByRole('alert').textContent).toContain('Stopped')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(sent).toEqual(['try_again'])
  })

  it('names the work it is doing', () => {
    useChatVoiceStore.setState({
      panel: panel({ status: 'working', work: 'Checking the chat' })
    })
    render(<ChatVoiceError />)
    expect(screen.getByRole('status').textContent).toContain('Checking the chat')
  })

  it('turns a "Thinking" that never ends into an error', () => {
    const show = vi.fn()
    const thinking = panel({ status: 'thinking' })
    watchThinking(thinking, show)
    act(() => void vi.advanceTimersByTime(STUCK_AFTER_MS - 1))
    watchThinking(thinking, show)
    act(() => void vi.advanceTimersByTime(1))
    expect(show).toHaveBeenCalledOnce()
    expect(show.mock.calls[0]![0].status).toBe('error')
    expect(show.mock.calls[0]![0].error.next).toBe('needs_you')
  })

  it('leaves an answered "Thinking" alone', () => {
    const show = vi.fn()
    watchThinking(panel({ status: 'thinking' }), show)
    watchThinking(panel({ status: 'speaking' }), show)
    act(() => void vi.advanceTimersByTime(STUCK_AFTER_MS * 2))
    expect(show).not.toHaveBeenCalled()
  })
})
