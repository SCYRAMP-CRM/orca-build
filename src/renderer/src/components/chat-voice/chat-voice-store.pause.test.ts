import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from './chat-voice-commands'

// The page's half of the three spoken commands (item 352): Paused, resume by button, hang-up from the service, no reconnect.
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
      // The microphone follows the mute switch: a closing is what the test counts.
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
const { chatVoiceStatus, chatVoiceStatusLabel } = await import('./chat-voice-status')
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

describe('Paused on the page', () => {
  it('shows Paused when the service says so, and not before', async () => {
    await live()
    expect(state().paused).toBe(false)
    tell({ type: 'paused', paused: true })
    expect(state().paused).toBe(true)
    expect(
      chatVoiceStatus({ phase: 'live', muted: false, paused: true, panelStatus: 'speaking' })
    ).toBe('paused')
  })

  it('takes the state from the panel too, so pausing by voice and by button are one state', async () => {
    await live()
    tell({ type: 'panel', status: 'paused', paused: true, tasks: [], records: [], lines: [] })
    expect(state().paused).toBe(true)
    tell({ type: 'panel', status: 'ready', paused: false, tasks: [], records: [], lines: [] })
    expect(state().paused).toBe(false)
  })

  it('the Pause and Resume buttons ask the service, which answers with the state', async () => {
    await live()
    state().setPaused(true)
    expect(harness.sent).toContainEqual({ type: 'pause', data: {} })
    expect(state().paused).toBe(false)
    tell({ type: 'paused', paused: true })
    state().setPaused(false)
    expect(harness.sent).toContainEqual({ type: 'resume', data: {} })
    tell({ type: 'paused', paused: false })
    expect(state().paused).toBe(false)
  })

  it('labels the state in words', () => {
    const t = ((_key: string, fallback: string) => fallback) as Parameters<
      typeof chatVoiceStatusLabel
    >[1]
    expect(chatVoiceStatusLabel('paused', t)).toBe('Paused')
    expect(chatVoiceStatusLabel('pausedMuted', t)).toBe('Paused · Muted')
  })
})

describe('Mute and Paused together', () => {
  it('are two switches: paused shows over muted, each works alone, and resuming leaves the microphone off', async () => {
    await live()
    state().toggleMuted()
    tell({ type: 'paused', paused: true })
    expect(
      chatVoiceStatus({
        phase: 'live',
        muted: state().muted,
        paused: state().paused,
        panelStatus: 'ready'
      })
    ).toBe('pausedMuted')
    expect(harness.muted).toEqual([true])
    // resuming by the button does not unmute
    state().setPaused(false)
    tell({ type: 'paused', paused: false })
    expect(state().muted).toBe(true)
    expect(
      chatVoiceStatus({
        phase: 'live',
        muted: state().muted,
        paused: state().paused,
        panelStatus: 'ready'
      })
    ).toBe('muted')
    // unmuting does not resume
    tell({ type: 'paused', paused: true })
    state().toggleMuted()
    expect(state().paused).toBe(true)
    expect(state().muted).toBe(false)
    expect(
      chatVoiceStatus({ phase: 'live', muted: false, paused: true, panelStatus: 'ready' })
    ).toBe('paused')
  })
})

describe('Hang-up from the service', () => {
  it('ends the call like the End call button, with the tone, and starts nothing again', async () => {
    await live()
    tell({ type: 'paused', paused: true })
    const before = harness.offers.length
    tell({ type: 'hangup', reason: 'voice' })
    expect(harness.tones).toBe(1)
    expect(harness.closed).toBeGreaterThanOrEqual(1)
    expect(state().phase).toBe('idle')
    expect(state().chat).toBeNull()
    expect(state().paused).toBe(false)
    expect(state().notice).toBeNull()
    // the service closing its side a moment later is no failure, and nothing reconnects
    harness.handlers!.onClose('The voice ended the call.')
    await settle()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(state().phase).toBe('idle')
    expect(state().notice).toBeNull()
    expect(harness.offers.length).toBe(before)
  })

  it('hangs up the same way when not paused', async () => {
    await live()
    tell({ type: 'hangup', reason: 'voice' })
    expect(state().phase).toBe('idle')
    expect(harness.tones).toBe(1)
    expect(harness.sent.filter((m) => m.type === 'interrupt')).toEqual([])
  })

  it('the End button plays no tone', async () => {
    await live()
    state().end()
    expect(harness.tones).toBe(0)
  })
})

describe('Paused through a drop and a move', () => {
  it('a call that drops during a pause comes back paused when started again, and a new call does not', async () => {
    await live()
    tell({ type: 'paused', paused: true })
    harness.handlers!.onClose('The sound connection failed.')
    expect(state().phase).toBe('ended')
    expect(state().paused).toBe(true)
    await state().start(A, { again: true })
    await settle()
    expect(harness.offers.at(-1)).toMatchObject({ paused: true })
    expect(state().paused).toBe(true)
    state().end()
    await state().start(A)
    await settle()
    expect(harness.offers.at(-1)).toMatchObject({ paused: false })
    expect(state().paused).toBe(false)
  })

  it('a drop while listening comes back listening', async () => {
    await live()
    harness.handlers!.onClose('The call was closed.')
    await state().start(A, { again: true })
    await settle()
    expect(harness.offers.at(-1)).toMatchObject({ paused: false })
  })

  it('stays paused when the call moves to another chat', async () => {
    await live()
    tell({ type: 'paused', paused: true })
    tell({
      type: 'follow',
      chat: { key: 'pc:b', sessionId: 'b', hostId: 'local', botId: 'x', label: 'B' }
    })
    await settle()
    expect(state().chat?.sessionId).toBe('b')
    expect(state().paused).toBe(true)
    // the new chat's panel keeps saying so
    tell({ type: 'panel', status: 'paused', paused: true, tasks: [], records: [], lines: [] })
    expect(state().paused).toBe(true)
  })
})

describe('A hidden page, a locked phone', () => {
  it('does nothing of its own: a pause, a resume and a hang-up that all arrive late are shown in order, and nothing reconnects', async () => {
    await live()
    const before = harness.offers.length
    const sentBefore = harness.sent.length
    // The page was asleep: what the service decided meanwhile arrives together when it wakes.
    for (const message of [
      { type: 'paused', paused: true },
      { type: 'paused', paused: false },
      { type: 'paused', paused: true },
      { type: 'hangup', reason: 'voice' }
    ]) {
      tell(message)
    }
    expect(state().phase).toBe('idle')
    expect(harness.tones).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 100))
    // the page never sent a pause, a resume or a hang-up of its own, and made no second call
    expect(harness.sent.slice(sentBefore)).toEqual([])
    expect(harness.offers.length).toBe(before)
    expect(state().paused).toBe(false)
  })

  it('a page that wakes after the service ended the call shows no notice and starts nothing', async () => {
    await live()
    tell({ type: 'hangup', reason: 'voice' })
    harness.handlers!.onClose('The call was closed.')
    expect(state().notice).toBeNull()
    expect(state().phase).toBe('idle')
  })
})
