// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatVoiceChat } from './chat-voice-commands'

// The page half of the two call modes (Normal, Listen and Done) and of the noisy place, with a stand-in for the call.
const harness = vi.hoisted(() => ({
  early: null as string | null,
  inputs: [] as Record<string, unknown>[],
  handlers: null as null | {
    onOpen(): void
    onMessage(data: Record<string, unknown>): void
    onClose(reason: string): void
    onMicrophoneLost?(why: 'microphone' | 'connection'): void
  },
  sent: [] as { type: string; data: Record<string, unknown> }[],
  calls: [] as string[]
}))

vi.mock('./chat-voice-service', () => ({ chatVoiceBridgeMode: () => 'pc' }))
vi.mock('./chat-voice-connection', () => ({
  openChatVoiceConnection: async (
    input: Record<string, unknown>,
    handlers: NonNullable<typeof harness.handlers>
  ) => {
    harness.inputs.push(input)
    harness.handlers = handlers
    // The service named its mode before the page finished setting the call up.
    if (harness.early) {
      handlers.onMessage({ type: 'mode', mode: harness.early })
    }
    return {
      send: (type: string, data: Record<string, unknown>) => harness.sent.push({ type, data }),
      setOpen: (open: boolean) => harness.calls.push(open ? 'open' : 'closed'),
      setNoisy: (on: boolean) => harness.calls.push(on ? 'noisy-on' : 'noisy-off'),
      tone: (kind: string) => harness.calls.push(`tone-${kind}`),
      levels: () => ({ mic: 0, voice: 0 }),
      close: () => harness.calls.push('close'),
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

const { useChatVoiceStore, CHAT_VOICE_END_GRACE_MS } = await import('./chat-voice-store')
const { useChatVoiceTalkStore, talkTap, cancelTalk } = await import('./chat-voice-button-mode')
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const chatA: ChatVoiceChat = {
  sessionId: 'a',
  target: { kind: 'local' },
  agent: 'claude',
  title: 'A'
}
const told = () => harness.sent.map((entry) => entry.type).filter((type) => type.startsWith('ptt_'))
const modes = () =>
  harness.sent.filter((entry) => entry.type === 'mode').map((entry) => entry.data.mode)
const service = (mode: string) => harness.handlers!.onMessage({ type: 'mode', mode })
const state = () => useChatVoiceTalkStore.getState()

/** A call that is up; the service names its mode unless asked not to (an older service). */
async function call(options: { settings?: Record<string, string>; said?: string | null } = {}) {
  // The previous test's call is cleared without the owner's End (which would close its connection a moment later).
  useChatVoiceStore.getState().finish()
  harness.inputs.length = 0
  harness.sent.length = 0
  harness.calls.length = 0
  useChatVoiceStore.setState({ settings: options.settings ?? {} })
  await useChatVoiceStore.getState().start(chatA)
  await settle()
  harness.handlers!.onOpen()
  if (options.said !== null) {
    service(options.said ?? 'normal')
  }
}
/** In Listen and Done, as the owner would get there. */
async function listenDone() {
  await call()
  useChatVoiceStore.getState().setMode('listen-done')
  service('listen-done')
  harness.sent.length = 0
  harness.calls.length = 0
}

beforeEach(() => {
  window.localStorage.clear()
  harness.early = null
})

describe('every call starts in Normal', () => {
  it('open microphone, no saved choice sent, and no switch until the service names its mode', async () => {
    await call({ settings: {}, said: null })
    expect(harness.inputs[0]).toMatchObject({ settings: {} })
    expect(state()).toMatchObject({ mode: 'normal', listening: false, modeKnown: false })
    expect(harness.calls).toEqual(['open'])
    // An older service cannot switch or take a press: nothing is shown and nothing is sent.
    useChatVoiceStore.getState().setMode('listen-done')
    talkTap()
    expect(harness.sent).toEqual([])
    expect(state().mode).toBe('normal')
    service('normal')
    expect(state().modeKnown).toBe(true)
  })

  it('an old saved choice of Listen and Done (the former Talking setting) is dropped and not sent', async () => {
    window.localStorage.setItem(
      'orca:chat-voice:settings',
      JSON.stringify({ input: 'button', vad: 'x' })
    )
    const { loadVoiceSettings } = await import('./chat-voice-memory')
    expect(loadVoiceSettings()).toEqual({ vad: 'x' })
  })

  it('the service naming its mode before the page has bound the call is not lost', async () => {
    harness.early = 'normal'
    await call({ said: null })
    expect(state().modeKnown).toBe(true)
    harness.early = null
  })

  it('a call that follows a call starts in Normal again', async () => {
    await listenDone()
    await call({ said: null })
    expect(state().mode).toBe('normal')
    expect(harness.calls).toContain('open')
  })
})

describe('switching during the call', () => {
  it('to Listen and Done: the service is told, the microphone closes, no new call', async () => {
    await call()
    harness.calls.length = 0
    useChatVoiceStore.getState().setMode('listen-done')
    expect(modes()).toEqual(['listen-done'])
    expect(state().mode).toBe('listen-done')
    expect(harness.calls).toEqual(['closed'])
    expect(harness.inputs).toHaveLength(1)
    service('listen-done')
    expect(state().mode).toBe('listen-done')
  })

  it('back to Normal: the microphone opens again, unless muted', async () => {
    await listenDone()
    useChatVoiceStore.getState().setMode('normal')
    expect(modes()).toEqual(['normal'])
    expect(harness.calls).toEqual(['open'])
    service('normal')
    useChatVoiceStore.getState().toggleMuted()
    expect(harness.calls.at(-1)).toBe('closed')
    useChatVoiceStore.getState().setMode('listen-done')
    // In Listen and Done the microphone is closed anyway, and a press opens it whatever the mute switch says.
    service('listen-done')
    harness.calls.length = 0
    talkTap()
    expect(harness.calls).toContain('open')
    cancelTalk()
    useChatVoiceStore.getState().setMode('normal')
    expect(harness.calls.at(-1)).toBe('closed')
    useChatVoiceStore.getState().toggleMuted()
    expect(harness.calls.at(-1)).toBe('open')
  })

  it('a turn open in Listen and Done ends when the mode changes: cancelled first, nothing sent, and the screen says so', async () => {
    await listenDone()
    talkTap()
    expect(state().listening).toBe(true)
    useChatVoiceStore.getState().setMode('normal')
    expect(harness.sent.map((entry) => entry.type)).toEqual(['ptt_start', 'ptt_cancel', 'mode'])
    expect(state()).toMatchObject({ listening: false, mode: 'normal', talkNote: 'mode' })
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(told()).toEqual(['ptt_start', 'ptt_cancel'])
    expect(harness.calls.at(-1)).toBe('open')
  })

  it('a manual turn open in Normal ends when switching to Listen and Done, and the microphone then closes', async () => {
    await call()
    talkTap()
    harness.calls.length = 0
    useChatVoiceStore.getState().setMode('listen-done')
    expect(harness.sent.map((entry) => entry.type).slice(-3)).toEqual([
      'ptt_start',
      'ptt_cancel',
      'mode'
    ])
    expect(state()).toMatchObject({ listening: false, talkNote: 'mode' })
    expect(harness.calls.at(-1)).toBe('closed')
  })

  it('words being said in Normal when it is left are not sent by themselves, and the screen says so', async () => {
    await call()
    // The service's own voice detection says words are being said.
    useChatVoiceStore.setState({
      panel: {
        status: 'listening',
        tasks: [],
        records: [],
        lines: [],
        cancel: false,
        asked: null,
        waitingToSay: 0,
        notesOff: false
      }
    })
    useChatVoiceStore.getState().setMode('listen-done')
    expect(state().talkNote).toBe('mode')
    expect(told()).toEqual([])
  })

  it('the service has the last word: a mode it names is followed, a change of its own too', async () => {
    await call()
    service('listen-done')
    expect(state().mode).toBe('listen-done')
    expect(harness.calls.at(-1)).toBe('closed')
    harness.handlers!.onMessage({
      type: 'panel',
      status: 'listening',
      mode: 'normal',
      tasks: [],
      records: [],
      lines: []
    })
    expect(state().mode).toBe('normal')
    expect(harness.calls.at(-1)).toBe('open')
  })

  it('an answer to an earlier request does not undo a newer one', async () => {
    await call()
    useChatVoiceStore.getState().setMode('listen-done')
    useChatVoiceStore.getState().setMode('normal')
    service('listen-done')
    expect(state().mode).toBe('normal')
    service('normal')
    expect(state().mode).toBe('normal')
    expect(modes()).toEqual(['listen-done', 'normal'])
  })

  it('asking for the mode it is already in sends nothing', async () => {
    await call()
    useChatVoiceStore.getState().setMode('normal')
    expect(modes()).toEqual([])
  })
})

describe('a manual turn in Normal (Listen, talk, Done)', () => {
  it('opens and sends with the same messages, and never closes the microphone; the call stays in Normal', async () => {
    await call()
    harness.calls.length = 0
    talkTap()
    expect(state().listening).toBe(true)
    talkTap()
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(told()).toEqual(['ptt_start', 'ptt_end'])
    expect(harness.calls).not.toContain('closed')
    expect(state()).toMatchObject({ mode: 'normal', listening: false })
    expect(modes()).toEqual([])
  })

  it('a cancel drops it and the microphone stays open', async () => {
    await call()
    talkTap()
    cancelTalk()
    expect(told()).toEqual(['ptt_start', 'ptt_cancel'])
    expect(harness.calls).not.toContain('closed')
  })

  it('a muted microphone takes no press: nothing would be heard', async () => {
    await call()
    useChatVoiceStore.getState().toggleMuted()
    talkTap()
    expect(state().listening).toBe(false)
    expect(told()).toEqual([])
  })
})

describe('the screen follows the service on turns', () => {
  const turn = (open: boolean, by: string, ended?: string) =>
    harness.handlers!.onMessage({ type: 'turn', open, by, ...(ended ? { ended } : {}) })

  it('a turn the service opens by voice shows as open and closes when it says so, with nothing sent', async () => {
    await listenDone()
    turn(true, 'voice')
    expect(state().listening).toBe(true)
    expect(harness.calls).toContain('open')
    turn(false, 'voice', 'done')
    expect(state().listening).toBe(false)
    expect(harness.calls.at(-1)).toBe('tone-stop')
    expect(told()).toEqual([])
  })

  it("the service's echo of the owner's own Listen and Done changes nothing", async () => {
    await listenDone()
    talkTap()
    turn(true, 'button')
    expect(state().listening).toBe(true)
    talkTap()
    turn(false, 'button', 'done')
    expect(state().listening).toBe(false)
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(told()).toEqual(['ptt_start', 'ptt_end'])
  })

  it('a loud microphone alone is not words being said: no note when the service does not hear any', async () => {
    await call()
    useChatVoiceStore.getState().setMode('listen-done')
    expect(state().talkNote).toBeNull()
  })
})

describe('Listen and Done', () => {
  it('a tap opens, the next tap sends; the service is told begin and end', async () => {
    await listenDone()
    talkTap()
    expect(state().listening).toBe(true)
    expect(harness.calls).toEqual(['open', 'tone-start'])
    talkTap()
    expect(state().listening).toBe(false)
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(told()).toEqual(['ptt_start', 'ptt_end'])
    expect(harness.calls.slice(-2)).toEqual(['closed', 'tone-stop'])
  })

  it('cancel tells the service to drop it and never sends the end', async () => {
    await listenDone()
    talkTap()
    cancelTalk()
    await new Promise((resolve) => setTimeout(resolve, 320))
    expect(told()).toEqual(['ptt_start', 'ptt_cancel'])
    expect(harness.calls).toContain('closed')
  })

  it('the microphone taken away, a dropped connection, a hidden page and a move each end it closed with nothing sent', async () => {
    for (const how of ['microphone', 'connection', 'hidden', 'moved'] as const) {
      await listenDone()
      talkTap()
      expect(state().listening).toBe(true)
      if (how === 'microphone' || how === 'connection') {
        harness.handlers!.onMicrophoneLost!(how)
      } else if (how === 'hidden') {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      } else {
        harness.handlers!.onMessage({
          type: 'follow',
          chat: { key: 'pc:b', sessionId: 'b', hostId: 'local', botId: 'x', label: 'B' }
        })
        await settle()
      }
      expect(state().listening, how).toBe(false)
      expect(state().talkNote, how).toBe(how)
      expect(told(), how).toEqual(['ptt_start', 'ptt_cancel'])
      expect(harness.calls, how).toContain('closed')
    }
  })

  it('moving to a listed chat by tap also ends the press', async () => {
    await listenDone()
    talkTap()
    useChatVoiceStore.getState().goToChat('pc:b')
    expect(state().listening).toBe(false)
    expect(told()).toEqual(['ptt_start', 'ptt_cancel'])
  })

  it('ending the call while open closes the microphone and the call', async () => {
    await listenDone()
    talkTap()
    vi.useFakeTimers()
    useChatVoiceStore.getState().end()
    // The microphone is closed at once; the call stays open a moment so that the service gets "end" first.
    expect(state().listening).toBe(false)
    expect(harness.sent.map((entry) => entry.type)).toContain('end')
    vi.advanceTimersByTime(CHAT_VOICE_END_GRACE_MS + 10)
    vi.useRealTimers()
    expect(harness.calls.at(-1)).toBe('close')
    expect(harness.calls).toContain('closed')
  })

  it('a dropped call (closed by the other side) leaves nothing open', async () => {
    await listenDone()
    talkTap()
    harness.handlers!.onClose('The call was closed.')
    expect(state().listening).toBe(false)
    expect(useChatVoiceStore.getState().phase).toBe('ended')
    expect(harness.calls).toContain('closed')
  })

  it('Mute never ends or sends a turn', async () => {
    await call()
    harness.calls.length = 0
    useChatVoiceStore.getState().toggleMuted()
    useChatVoiceStore.getState().toggleMuted()
    expect(harness.calls).toEqual(['closed', 'open'])
    expect(told()).toEqual([])
  })
})

describe('the noisy place', () => {
  it('is remembered on this device and passed to the next call', async () => {
    useChatVoiceStore.getState().setNoisy(true, false)
    expect(JSON.parse(window.localStorage.getItem('orca:chat-voice:settings') ?? '{}')).toEqual({
      noisy: 'on'
    })
    await call({ settings: { noisy: 'on' } })
    expect(harness.inputs[0]).toMatchObject({ settings: { noisy: 'on' } })
    useChatVoiceStore.getState().setNoisy(false, false)
    expect(JSON.parse(window.localStorage.getItem('orca:chat-voice:settings') ?? '{}')).toEqual({})
  })

  it('changes a running call at once when the service allows it, with no new call', async () => {
    await call()
    useChatVoiceStore.getState().setNoisy(true, true)
    expect(harness.sent.filter((entry) => entry.type === 'noisy')).toEqual([
      { type: 'noisy', data: { on: true } }
    ])
    expect(harness.calls).toContain('noisy-on')
    expect(useChatVoiceStore.getState().callSettings.noisy).toBe('on')
    expect(JSON.stringify(useChatVoiceStore.getState().settings)).toBe(
      JSON.stringify(useChatVoiceStore.getState().callSettings)
    )
    useChatVoiceStore.getState().setNoisy(false, true)
    expect(harness.sent.findLast((entry) => entry.type === 'noisy')?.data).toEqual({ on: false })
    expect(useChatVoiceStore.getState().callSettings.noisy).toBeUndefined()
  })

  it('waits for the next call when the service cannot change it live', async () => {
    await call()
    useChatVoiceStore.getState().setNoisy(true, false)
    expect(harness.sent.filter((entry) => entry.type === 'noisy')).toEqual([])
    expect(useChatVoiceStore.getState().settings.noisy).toBe('on')
    expect(useChatVoiceStore.getState().callSettings.noisy).toBeUndefined()
  })
})
