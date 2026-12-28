// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatVoiceTalkButton } from './ChatVoiceTalkButton'
import { bindTalk, followMode, switchMode, useChatVoiceTalkStore } from './chat-voice-button-mode'
import { HOLD_MS, TAIL_MS } from './chat-voice-talk'
import type { ChatVoiceConnection } from './chat-voice-connection'
import { useChatVoiceStore } from './chat-voice-store'

const told: string[] = []
const mic: boolean[] = []
const call = {
  send: (type: string) => told.push(type),
  setOpen: (open: boolean) => mic.push(open),
  tone: () => {},
  setNoisy: () => {},
  levels: () => ({ mic: 0, voice: 0 }),
  close: () => {},
  echoCancellation: true,
  microphone: 'fake',
  sampleMicrophone: () => Promise.reject(new Error('no microphone'))
} as unknown as ChatVoiceConnection

beforeEach(() => {
  vi.useFakeTimers()
  told.length = 0
  mic.length = 0
  useChatVoiceStore.setState({ phase: 'live', paused: false, muted: false })
  bindTalk(call, useChatVoiceStore.getState)
  // The service names its mode: Normal, and the owner switches to Listen and Done (the big button).
  followMode('normal')
  switchMode('listen-done')
  followMode('listen-done')
  told.length = 0
  mic.length = 0
})
afterEach(() => {
  cleanup()
  bindTalk(null, useChatVoiceStore.getState)
  vi.useRealTimers()
})

const button = () => screen.getByRole('button', { name: /Listening|Not listening/ })

describe('the talk button', () => {
  it('shows Not listening, and Listening with a Cancel once opened', () => {
    render(<ChatVoiceTalkButton />)
    expect(button().getAttribute('data-chat-voice-talk-button')).toBe('closed')
    expect(screen.queryByLabelText(/Cancel/)).toBeNull()
    fireEvent.keyDown(button(), { key: ' ' })
    expect(button().getAttribute('data-chat-voice-talk-button')).toBe('listening')
    expect(screen.getByLabelText(/Cancel/)).toBeTruthy()
  })

  it('a quick press opens, the next press sends', () => {
    render(<ChatVoiceTalkButton />)
    fireEvent.pointerDown(button(), { pointerId: 1, button: 0 })
    vi.advanceTimersByTime(60)
    fireEvent.pointerUp(button(), { pointerId: 1 })
    expect(told).toEqual(['ptt_start'])
    fireEvent.pointerDown(button(), { pointerId: 2, button: 0 })
    fireEvent.pointerUp(button(), { pointerId: 2 })
    act(() => void vi.advanceTimersByTime(TAIL_MS))
    expect(told).toEqual(['ptt_start', 'ptt_end'])
    expect(mic).toEqual([true, false])
  })

  it('holding and letting go sends; a lost touch drops', () => {
    render(<ChatVoiceTalkButton />)
    fireEvent.pointerDown(button(), { pointerId: 1, button: 0 })
    vi.advanceTimersByTime(HOLD_MS + 50)
    fireEvent.pointerUp(button(), { pointerId: 1 })
    act(() => void vi.advanceTimersByTime(TAIL_MS))
    expect(told).toEqual(['ptt_start', 'ptt_end'])
    told.length = 0
    fireEvent.pointerDown(button(), { pointerId: 3, button: 0 })
    vi.advanceTimersByTime(HOLD_MS + 50)
    fireEvent.pointerCancel(button(), { pointerId: 3 })
    expect(told).toEqual(['ptt_start', 'ptt_cancel'])
    expect(useChatVoiceTalkStore.getState().listening).toBe(false)
    expect(screen.getByRole('status').textContent).toMatch(/touch was lost/)
  })

  it('the button going away in the middle of a hold closes the microphone', () => {
    const view = render(<ChatVoiceTalkButton />)
    fireEvent.pointerDown(button(), { pointerId: 1, button: 0 })
    view.unmount()
    expect(told).toEqual(['ptt_start', 'ptt_cancel'])
    expect(mic.at(-1)).toBe(false)
  })

  it('Cancel and Escape drop what was said', () => {
    render(<ChatVoiceTalkButton />)
    fireEvent.keyDown(button(), { key: 'Enter' })
    fireEvent.click(screen.getByLabelText(/Cancel/))
    expect(told).toEqual(['ptt_start', 'ptt_cancel'])
    told.length = 0
    fireEvent.keyDown(button(), { key: 'Enter' })
    fireEvent.keyDown(button(), { key: 'Escape' })
    expect(told).toEqual(['ptt_start', 'ptt_cancel'])
  })

  it('still works while the call is paused: the press is how "resume listening" is said', () => {
    useChatVoiceStore.setState({ paused: true })
    render(<ChatVoiceTalkButton />)
    expect((button() as HTMLButtonElement).disabled).toBe(false)
    fireEvent.keyDown(button(), { key: ' ' })
    expect(told).toEqual(['ptt_start'])
  })

  it('in Normal it is a small Listen button for one manual turn, and the microphone is never closed for it', () => {
    switchMode('normal')
    followMode('normal')
    mic.length = 0
    render(<ChatVoiceTalkButton />)
    expect(screen.getByRole('button', { name: /Not listening/ }).textContent).toBe('Listen')
    fireEvent.keyDown(button(), { key: ' ' })
    expect(screen.getByRole('button', { name: /Listening/ }).textContent).toBe('Done')
    fireEvent.keyDown(button(), { key: ' ' })
    act(() => void vi.advanceTimersByTime(TAIL_MS))
    expect(told).toEqual(['mode', 'ptt_start', 'ptt_end'])
    expect(mic).not.toContain(false)
    expect(useChatVoiceTalkStore.getState().mode).toBe('normal')
  })

  it('in Normal it is disabled while muted, and the strip beside the orb has no Listen in Normal', () => {
    switchMode('normal')
    followMode('normal')
    useChatVoiceStore.setState({ muted: true })
    const view = render(<ChatVoiceTalkButton />)
    expect((button() as HTMLButtonElement).disabled).toBe(true)
    view.unmount()
    useChatVoiceStore.setState({ muted: false })
    render(<ChatVoiceTalkButton compact />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is not there while the service has not named a mode (an older one cannot take a press)', () => {
    bindTalk(call, useChatVoiceStore.getState)
    render(<ChatVoiceTalkButton />)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says the mode changed when it ends a turn', () => {
    render(<ChatVoiceTalkButton />)
    fireEvent.keyDown(button(), { key: ' ' })
    act(() => switchMode('normal'))
    expect(screen.getByRole('status').textContent).toMatch(/mode changed/)
  })
})
