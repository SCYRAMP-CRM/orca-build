// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from '../chat-voice-commands'

// The page's side of the call shown in the chat (item 358): which chat a line is filed under, the end of a call, reload and delete.
const harness = vi.hoisted(() => ({
  handlers: null as null | { onMessage(data: Record<string, unknown>): void }
}))

vi.mock('../chat-voice-connection', () => ({
  openChatVoiceConnection: async (
    _input: unknown,
    handlers: NonNullable<typeof harness.handlers>
  ) => {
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
vi.mock('../chat-voice-bridge', () => ({
  openChatVoiceBridge: () => ({ report: () => {}, perform: async () => ({}), close: () => {} })
}))
vi.mock('../chat-voice-directory-live', () => ({
  openVoiceChat: (entry: { sessionId: string; label: string }): ChatVoiceChat => ({
    sessionId: entry.sessionId,
    target: { kind: 'local' },
    agent: 'claude',
    title: entry.label
  })
}))

const { useChatVoiceStore } = await import('../chat-voice-store')
const { loadVoiceHistory } = await import('../chat-voice-memory')
const { useShowCallStore } = await import('./chat-voice-in-chat-store')
const { forgetHistory, endedPatch } = await import('./chat-voice-in-chat-history')
const { forgetHeldLines } = await import('./chat-voice-reconcile')
const { turnsOfSession, voiceRowsOf } = await import('./chat-voice-in-chat-lines')

const chat = (sessionId: string): ChatVoiceChat => ({
  sessionId,
  target: { kind: 'local' },
  agent: 'claude',
  title: sessionId
})
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const panel = (lines: { who: string; at: number; text: string; messageId?: string }[]) => ({
  type: 'panel',
  status: 'listening',
  tasks: [],
  records: [],
  lines,
  cancel: false,
  asked: null,
  waitingToSay: 0,
  notesOff: false
})
const texts = (key: string) => (useChatVoiceStore.getState().history[key] ?? []).map((t) => t.text)

beforeEach(async () => {
  window.localStorage.clear()
  forgetHeldLines()
  useChatVoiceStore.getState().end()
  useChatVoiceStore.setState({ history: {} })
  useShowCallStore.setState({ mode: 'chat' })
  await useChatVoiceStore.getState().start(chat('a'))
  await settle()
})

describe('moving a call', () => {
  const follow = (to: string) =>
    harness.handlers!.onMessage({
      type: 'follow',
      reason: 'spoken',
      chat: { key: `local:${to}`, sessionId: to, hostId: 'local', botId: 'b', label: to }
    })

  it('keeps the old lines where they were said and files the new ones in the new chat', async () => {
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'in a' }]))
    follow('b')
    await settle()
    harness.handlers!.onMessage(panel([{ who: 'you', at: 20, text: 'in b' }]))
    expect(texts('local:a')).toEqual(['in a'])
    expect(texts('local:b')).toEqual(['in b'])
  })

  it('files a panel that arrives while the move is still going under the new chat', async () => {
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'in a' }]))
    follow('b')
    // The service's first panel from the new chat comes right behind its "follow".
    harness.handlers!.onMessage(panel([{ who: 'note', at: 21, text: 'Moved here from a' }]))
    await settle()
    expect(texts('local:a')).toEqual(['in a'])
    expect(texts('local:b')).toEqual(['Moved here from a'])
  })
})

describe('moving a call shown separately', () => {
  it('files every line under the chat the call began in, exactly as before', async () => {
    useShowCallStore.setState({ mode: 'separate' })
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'in a' }]))
    harness.handlers!.onMessage({
      type: 'follow',
      reason: 'spoken',
      chat: { key: 'local:b', sessionId: 'b', hostId: 'local', botId: 'b', label: 'b' }
    })
    await settle()
    harness.handlers!.onMessage(panel([{ who: 'you', at: 20, text: 'after the move' }]))
    expect(texts('local:a')).toEqual(['in a', 'after the move'])
    expect(texts('local:b')).toEqual([])
  })
})

describe('lines of the call', () => {
  it('survive a reload, in place', () => {
    harness.handlers!.onMessage(
      panel([
        { who: 'you', at: 10, text: 'Check the tests please' },
        { who: 'sent', at: 12, text: 'Check the tests.', messageId: 'm1' }
      ])
    )
    const reloaded = loadVoiceHistory()
    const turns = turnsOfSession(reloaded, 'a')
    expect(turns.map((t) => t.messageId)).toEqual([undefined, 'm1'])
    const { rows, joined } = voiceRowsOf(turns, new Map([['m1', 'Check the tests.']]))
    expect(rows).toEqual([])
    expect(joined.get('m1')?.said).toBe('Check the tests please')
  })

  it('go when the saved text is deleted, from the screen and from the device', () => {
    harness.handlers!.onMessage(panel([{ who: 'voice', at: 10, text: 'Hello' }]))
    useChatVoiceStore.setState({ history: forgetHistory(useChatVoiceStore.getState().history) })
    expect(useChatVoiceStore.getState().history).toEqual({})
    expect(loadVoiceHistory()).toEqual({})
    expect(
      voiceRowsOf(turnsOfSession(useChatVoiceStore.getState().history, 'a'), new Map()).rows
    ).toEqual([])
  })

  it('show a first half the service replaced only once', () => {
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'check the' }]))
    harness.handlers!.onMessage(panel([{ who: 'you', at: 12, text: 'check the tests' }]))
    const turns = turnsOfSession(useChatVoiceStore.getState().history, 'a')
    // Kept as the panel always kept them...
    expect(turns.map((t) => t.text)).toEqual(['check the', 'check the tests'])
    // ...and the chat draws the joined line only.
    const { rows } = voiceRowsOf(turns, new Map())
    expect(rows.map((r) => (r.kind === 'you' ? r.text : ''))).toEqual(['check the tests'])
  })

  it('of an earlier call are not taken for replaced ones by a later call of the same chat', async () => {
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'first call' }]))
    useChatVoiceStore.getState().end()
    // The new call's voice service starts with no lines of the old one.
    await useChatVoiceStore.getState().start(chat('a'))
    await settle()
    harness.handlers!.onMessage(panel([{ who: 'you', at: 50, text: 'second call' }]))
    const turns = turnsOfSession(useChatVoiceStore.getState().history, 'a')
    expect(turns.filter((t) => t.who === 'you').map((t) => [t.text, t.gone === true])).toEqual([
      ['first call', false],
      ['second call', false]
    ])
  })

  it('learn the chat’s message id after the sent line was kept', () => {
    harness.handlers!.onMessage(panel([{ who: 'sent', at: 12, text: 'Check.' }]))
    harness.handlers!.onMessage(panel([{ who: 'sent', at: 12, text: 'Check.', messageId: 'm7' }]))
    expect(turnsOfSession(useChatVoiceStore.getState().history, 'a')[0]?.messageId).toBe('m7')
  })
})

describe('the end of a call', () => {
  it('keeps the words the service reports while it answers End', () => {
    useChatVoiceStore.getState().end()
    harness.handlers!.onMessage(panel([{ who: 'you', at: 30, text: 'said just before End' }]))
    expect(texts('local:a')).toEqual(['said just before End'])
  })

  it('leaves the lines as they are: no "Call ended" line, as in the Claude app', () => {
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'hello' }]))
    useChatVoiceStore.setState({ phase: 'live', startedAt: Date.now() - 252_000 })
    useChatVoiceStore.getState().end()
    const turns = turnsOfSession(useChatVoiceStore.getState().history, 'a')
    expect(turns.map((turn) => turn.text)).toEqual(['hello'])
  })

  it('can be one quiet line in the chat, kept with the others, when the line is switched on', () => {
    const state = { phase: 'live', chat: chat('a'), startedAt: Date.now() - 252_000, history: {} }
    const patch = endedPatch(state, true)
    expect(patch?.history['local:a']?.at(-1)?.ended).toBeGreaterThanOrEqual(251)
    expect(loadVoiceHistory()['local:a']?.at(-1)?.ended).toBeGreaterThanOrEqual(251)
    expect(endedPatch(state, false)).toBeNull()
  })

  it('adds nothing and keeps nothing else while the call stays in its separate panel', () => {
    useShowCallStore.setState({ mode: 'separate' })
    harness.handlers!.onMessage(panel([{ who: 'you', at: 10, text: 'hello' }]))
    useChatVoiceStore.setState({ phase: 'live', startedAt: Date.now() - 60_000 })
    useChatVoiceStore.getState().end()
    expect(texts('local:a')).toEqual(['hello'])
  })
})
