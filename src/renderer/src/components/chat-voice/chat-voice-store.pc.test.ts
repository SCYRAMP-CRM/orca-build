import { describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from './chat-voice-commands'

// With the chat bridge on the computer ("pc"), the page reads nothing and carries out nothing: it only follows.
const harness = vi.hoisted(() => ({
  offers: [] as Record<string, unknown>[],
  handlers: null as null | { onMessage(data: Record<string, unknown>): void },
  bridgesOpened: 0
}))
vi.mock('./chat-voice-service', () => ({ chatVoiceBridgeMode: () => 'pc' }))
vi.mock('./chat-voice-connection', () => ({
  openChatVoiceConnection: async (
    input: Record<string, unknown>,
    handlers: NonNullable<typeof harness.handlers>
  ) => {
    harness.offers.push(input)
    harness.handlers = handlers
    return {
      send: () => {},
      setOpen: () => {},
      levels: () => ({ mic: 0, voice: 0 }),
      close: () => {},
      echoCancellation: true,
      microphone: 'fake',
      sampleMicrophone: () => Promise.reject(new Error('no microphone'))
    }
  }
}))
vi.mock('./chat-voice-bridge', () => ({
  openChatVoiceBridge: () => {
    harness.bridgesOpened += 1
    return {
      report: () => {},
      perform: async () => ({ id: '', ok: true, error: '' }),
      close: () => {}
    }
  }
}))
vi.mock('./chat-voice-directory-live', () => ({
  openVoiceChat: (entry: { sessionId: string; label: string }): ChatVoiceChat => ({
    sessionId: entry.sessionId,
    target: { kind: 'local' },
    agent: 'claude',
    title: entry.label
  })
}))

const { useChatVoiceStore } = await import('./chat-voice-store')
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

describe('the page when the computer holds the chat bridge', () => {
  it('asks for the computer’s bridge, names the chat by its session, and reads nothing itself', async () => {
    await useChatVoiceStore
      .getState()
      .start({ sessionId: 'a', target: { kind: 'local' }, agent: 'claude', title: 'A' })
    await settle()
    expect(harness.offers[0]).toMatchObject({ chatKey: 'pc:a', bridge: 'pc' })
    expect(harness.bridgesOpened).toBe(0)
  })

  it('follows a move by showing the chat, still without a bridge of its own', async () => {
    harness.handlers!.onMessage({
      type: 'follow',
      chat: { key: 'pc:b', sessionId: 'b', hostId: 'local', botId: 'x', label: 'B' }
    })
    await settle()
    expect(useChatVoiceStore.getState().chat?.sessionId).toBe('b')
    expect(harness.bridgesOpened).toBe(0)
  })
})
