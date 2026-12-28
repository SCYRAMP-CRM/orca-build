// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatVoiceSettings } from './ChatVoiceSettings'
import { useChatVoiceStore } from './chat-voice-store'

function service(features: string[] | undefined) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () => new Response(JSON.stringify({ groups: [], ...(features ? { features } : {}) }))
    )
  )
}

beforeEach(() => {
  window.localStorage.clear()
  useChatVoiceStore.setState({ settings: {}, callSettings: {}, phase: 'idle', chat: null })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('call settings: no choice of mode and no noisy place control', () => {
  it('has no Talking choice: every call starts in Normal and the mode is switched in the call', async () => {
    service(['live-noisy'])
    render(<ChatVoiceSettings />)
    await screen.findByRole('combobox', { name: 'Microphone' })
    expect(screen.queryByRole('combobox', { name: 'Talking' })).toBeNull()
    expect(screen.queryByText('Listen and Done')).toBeNull()
    expect(screen.queryByText(/spoken commands cannot be heard/)).toBeNull()
  })

  it('the Noisy place control is not on the page', async () => {
    service(['live-noisy'])
    render(<ChatVoiceSettings />)
    await screen.findByRole('combobox', { name: 'Microphone' })
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByText('Noisy place')).toBeNull()
  })

  it('an old saved choice of Listen and Done is not shown or used', async () => {
    service(['live-noisy'])
    window.localStorage.setItem('orca:chat-voice:settings', JSON.stringify({ input: 'button' }))
    const { loadVoiceSettings } = await import('./chat-voice-memory')
    useChatVoiceStore.setState({ settings: loadVoiceSettings() })
    render(<ChatVoiceSettings />)
    await screen.findByRole('combobox', { name: 'Microphone' })
    expect(screen.queryByText(/spoken commands cannot be heard/)).toBeNull()
    expect(useChatVoiceStore.getState().settings.input).toBeUndefined()
  })
})
