import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from './chat-voice-commands'

// The page's half of a move: what the store does when the service says "follow", and where commands go after it.
const harness = vi.hoisted(() => ({
  handlers: null as null | {
    onOpen(): void
    onMessage(data: Record<string, unknown>): void
    onClose(reason: string): void
  },
  sent: [] as { type: string; data: Record<string, unknown> }[],
  bridges: [] as { key: string; performed: Record<string, unknown>[]; closed: boolean }[]
}))

vi.mock('./chat-voice-connection', () => ({
  openChatVoiceConnection: async (
    _input: unknown,
    handlers: NonNullable<typeof harness.handlers>
  ) => {
    harness.handlers = handlers
    return {
      send: (type: string, data: Record<string, unknown>) => harness.sent.push({ type, data }),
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
  openChatVoiceBridge: (chat: ChatVoiceChat) => {
    const bridge = {
      key: `${chat.sessionId}`,
      performed: [] as Record<string, unknown>[],
      closed: false
    }
    harness.bridges.push(bridge)
    return {
      report: () => {},
      perform: async (command: { id: string }) => {
        bridge.performed.push(command)
        return { id: command.id, ok: true, error: '' }
      },
      close: () => {
        bridge.closed = true
      }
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

const chat = (sessionId: string): ChatVoiceChat => ({
  sessionId,
  target: { kind: 'local' },
  agent: 'claude',
  title: sessionId
})
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const results = () => harness.sent.filter((entry) => entry.type === 'result').map((e) => e.data)

describe('the page follows a move', () => {
  beforeEach(async () => {
    useChatVoiceStore.getState().end()
    harness.sent.length = 0
    harness.bridges.length = 0
    await useChatVoiceStore.getState().start(chat('a'))
    await settle()
  })

  const follow = async (to: string) => {
    harness.handlers!.onMessage({
      type: 'follow',
      reason: 'spoken',
      chat: { key: `local:${to}`, sessionId: to, hostId: 'local', botId: 'b', label: to }
    })
    await settle()
  }

  it('opens the chat the service names and keeps the talk going', async () => {
    await follow('b')
    expect(useChatVoiceStore.getState().chat?.sessionId).toBe('b')
    // the same talk: nothing was ended or restarted by the move
    expect(useChatVoiceStore.getState().phase).not.toBe('idle')
    expect(harness.bridges.map((b) => b.key)).toEqual(['a', 'b'])
    expect(harness.bridges[0]!.closed).toBe(false) // held a little while, for a sentence already on its way
  })

  it('carries a sentence said in the old chat out in the old chat, not the new one', async () => {
    await follow('b')
    harness.handlers!.onMessage({
      type: 'command',
      id: 'c1',
      op: 'send',
      text: 'run the tests',
      mode: 'queue',
      chatKey: 'local:a'
    })
    await settle()
    expect(harness.bridges[0]!.performed.map((c) => c.id)).toEqual(['c1'])
    expect(harness.bridges[1]!.performed).toEqual([])
  })

  it('never answers a permission request of the old chat after the move', async () => {
    await follow('b')
    harness.handlers!.onMessage({
      type: 'command',
      id: 'c2',
      op: 'approve',
      requestId: 'item#1',
      decision: 'accept',
      chatKey: 'local:a'
    })
    harness.handlers!.onMessage({
      type: 'command',
      id: 'c3',
      op: 'answer',
      requestId: 'item#2',
      answers: {},
      chatKey: 'local:a'
    })
    await settle()
    expect(harness.bridges.flatMap((b) => b.performed)).toEqual([])
    expect(results().map((r) => [r.id, r.ok])).toEqual([
      ['c2', false],
      ['c3', false]
    ])
  })

  it('answers a request of the new chat in the new chat', async () => {
    await follow('b')
    harness.handlers!.onMessage({
      type: 'command',
      id: 'c4',
      op: 'approve',
      requestId: 'item#1',
      decision: 'accept',
      chatKey: 'local:b'
    })
    await settle()
    expect(harness.bridges[1]!.performed.map((c) => c.id)).toEqual(['c4'])
  })

  it('refuses a command for a chat the talk never had', async () => {
    harness.handlers!.onMessage({
      type: 'command',
      id: 'c5',
      op: 'send',
      text: 'x',
      mode: 'queue',
      chatKey: 'local:zzz'
    })
    await settle()
    expect(results()).toEqual([expect.objectContaining({ id: 'c5', ok: false })])
  })

  it('does not follow into the chat it is already in, and ends everything on End', async () => {
    await follow('a')
    expect(harness.bridges).toHaveLength(1)
    await follow('b')
    useChatVoiceStore.getState().end()
    expect(harness.bridges.every((b) => b.closed)).toBe(true)
  })

  it('tells the service when the owner taps a listed chat', () => {
    useChatVoiceStore.getState().goToChat('local:f1')
    expect(harness.sent.at(-1)).toEqual({ type: 'go', data: { key: 'local:f1' } })
  })
})
