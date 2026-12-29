import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from './chat-voice-commands'

// Pressing End tells the service first (so a finished request is sent, as with "cut the call"); a drop says nothing.
const harness = vi.hoisted(() => ({
  offers: [] as Record<string, unknown>[],
  handlers: null as null | {
    onOpen(): void
    onMessage(data: Record<string, unknown>): void
    onClose(reason: string): void
  },
  sent: [] as { type: string; data: unknown }[],
  closed: 0,
  muted: [] as boolean[],
  tones: 0
}))

vi.mock('./chat-voice-service', () => ({ chatVoiceBridgeMode: () => 'pc' }))
vi.mock('./chat-voice-tone', () => ({
  playChatVoiceHangupTone: () => {
    harness.tones += 1
  }
}))
vi.mock('./chat-voice-connection', () => ({
  openChatVoiceConnection: async (
    input: Record<string, unknown>,
    handlers: NonNullable<typeof harness.handlers>
  ) => {
    harness.offers.push(input)
    harness.handlers = handlers
    return {
      send: (type: string, data: unknown) => harness.sent.push({ type, data }),
      setOpen: (open: boolean) => (open ? undefined : harness.muted.push(true)),
      levels: () => ({ mic: 0, voice: 0 }),
      close: () => {
        harness.closed += 1
      },
      echoCancellation: true,
      microphone: 'fake',
      sampleMicrophone: () => Promise.reject(new Error('no microphone'))
    }
  }
}))
vi.mock('./chat-voice-bridge', () => ({
  openChatVoiceBridge: () => ({
    report: () => {},
    perform: async () => ({ id: '', ok: true, error: '' }),
    close: () => {}
  })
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
const { CHAT_VOICE_END_GRACE_MS } = await import('./chat-voice-store')
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const A: ChatVoiceChat = { sessionId: 'a', target: { kind: 'local' }, agent: 'claude', title: 'A' }
const tell = (data: Record<string, unknown>) => harness.handlers!.onMessage(data)
const state = () => useChatVoiceStore.getState()

async function live(): Promise<void> {
  await state().start(A)
  await settle()
  harness.handlers!.onOpen()
}

beforeEach(() => {
  state().end()
  harness.offers.length = 0
  harness.sent.length = 0
  harness.closed = 0
  harness.muted.length = 0
  harness.tones = 0
})

beforeEach(() => {
  vi.useRealTimers()
  state().end()
  harness.offers.length = 0
  harness.sent.length = 0
  harness.closed = 0
})

describe('End on the page', () => {
  it('sends "end" before it closes, and closes when the service answers', async () => {
    await live()
    vi.useFakeTimers()
    state().end()
    expect(harness.sent.map((m) => m.type)).toEqual(['end'])
    expect(harness.closed).toBe(0)
    expect(state().phase).toBe('idle')
    vi.advanceTimersByTime(500)
    expect(harness.closed).toBe(0)
    tell({ type: 'end_done' })
    expect(harness.closed).toBe(1)
    vi.advanceTimersByTime(CHAT_VOICE_END_GRACE_MS + 10)
    expect(harness.closed).toBe(1)
  })

  it('does not wait for long when the service never answers', async () => {
    await live()
    vi.useFakeTimers()
    state().end()
    vi.advanceTimersByTime(CHAT_VOICE_END_GRACE_MS - 1)
    expect(harness.closed).toBe(0)
    vi.advanceTimersByTime(2)
    expect(harness.closed).toBe(1)
    expect(CHAT_VOICE_END_GRACE_MS).toBeLessThanOrEqual(3000)
  })

  it('a call started right after End is not closed by the late close of the old one', async () => {
    await live()
    vi.useFakeTimers()
    state().end()
    vi.useRealTimers()
    await state().start(A)
    await settle()
    harness.handlers!.onOpen()
    expect(state().phase).toBe('live')
    await new Promise((resolve) => setTimeout(resolve, CHAT_VOICE_END_GRACE_MS + 50))
    expect(state().phase).toBe('live')
  })

  it('a dropped connection sends no "end" (the request is kept for the return)', async () => {
    await live()
    harness.handlers!.onClose('The sound connection failed.')
    expect(harness.sent.map((m) => m.type)).not.toContain('end')
    expect(state().phase).toBe('ended')
  })

  it('a hang-up from the service sends no "end" either', async () => {
    await live()
    tell({ type: 'hangup', reason: 'voice' })
    expect(harness.sent.map((m) => m.type)).not.toContain('end')
  })
})

describe('another call took this one over', () => {
  it.each([
    [true, 'You started a call somewhere else, so it carries on there.'],
    [false, 'The call carries on in another window.']
  ])('stops listening and says where the call went (elsewhere: %s)', async (elsewhere, words) => {
    await live()
    tell({ type: 'taken_over', elsewhere })
    expect(state().muted).toBe(true)
    expect(harness.muted.length).toBeGreaterThan(0)
    expect(state().phase).toBe('live')
    harness.handlers!.onClose('The call was closed.')
    expect(state().phase).toBe('ended')
    expect(state().notice).toBe(words)
  })
})
