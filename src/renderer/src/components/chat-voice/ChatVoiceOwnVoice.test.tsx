// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatVoiceOnlyYou } from './ChatVoiceOnlyYou'
import { ChatVoiceOwnVoice, ChatVoiceOwnVoiceSample } from './ChatVoiceOwnVoice'
import {
  bindTalk,
  changeOnlyYou,
  holdMicrophone,
  unbindTalk,
  useChatVoiceTalkStore
} from './chat-voice-button-mode'
import type { ChatVoiceConnection } from './chat-voice-connection'
import { forgetOnlyYou, takeOwnVoiceMessage, useOnlyYouStore } from './chat-voice-own-voice'
import { useChatVoiceStore } from './chat-voice-store'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLElement
let root: Root
const calls: { url: string; method: string }[] = []
let status: Record<string, unknown>
const setOnlyYou = useChatVoiceStore.getState().setOnlyYou

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  calls.length = 0
  status = { available: true, enrolled: false, needSeconds: 8 }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET' })
      return new Response(JSON.stringify(String(url).endsWith('/delete') ? { ok: true } : status), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    })
  )
  useChatVoiceStore.setState({ phase: 'live', settings: {}, callSettings: {} })
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  forgetOnlyYou()
  useChatVoiceStore.setState({ phase: 'idle', settings: {}, callSettings: {}, setOnlyYou })
  useChatVoiceTalkStore.setState({ mode: 'normal' })
})

const render = (node: React.ReactNode): Promise<void> => act(async () => root.render(node))
const say = (data: Record<string, unknown>): Promise<void> =>
  act(async () => void takeOwnVoiceMessage({ type: 'own_words', ...data }))
const toggle = (): HTMLButtonElement => host.querySelector('[role="switch"]') as HTMLButtonElement

describe('the recording', () => {
  it('is not shown where the voice service has no model for it', async () => {
    status = { available: false, enrolled: false, needSeconds: 8 }
    await render(<ChatVoiceOwnVoice />)
    expect(host.textContent).toBe('')
  })

  it('says before recording what is kept and where', async () => {
    await render(<ChatVoiceOwnVoice />)
    expect(host.textContent).toContain('Only your words')
    expect(host.textContent).toContain('lighthouse')
    expect(host.textContent).toContain('3 seconds of this recording')
    expect(host.textContent).toContain('nowhere else')
    expect(host.textContent).toContain('Each microphone has its own recording')
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.map((b) => b.textContent)).toEqual(['Record', 'Not now'])
  })

  it('can be made again and deleted; deleting switches it off', async () => {
    const asked: boolean[] = []
    useChatVoiceStore.setState({ setOnlyYou: (on) => void asked.push(on) })
    status = { available: true, enrolled: true, createdAt: '2026-12-28', needSeconds: 8 }
    await render(<ChatVoiceOwnVoiceSample />)
    const buttons = [...host.querySelectorAll('button')]
    expect(buttons.map((b) => b.textContent)).toEqual([
      'Record again',
      'Delete my voice recordings'
    ])
    await act(async () => buttons[0].click())
    expect(useOnlyYouStore.getState().recording).toBe(true)
    await act(async () => buttons[1].click())
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/api/own-voice/delete'))).toBe(
      true
    )
    expect(asked).toEqual([false])
    expect(host.textContent).toContain('Your voice recordings are deleted, for every microphone.')
  })

  it('takes no room in the settings while there is none', async () => {
    await render(<ChatVoiceOwnVoiceSample />)
    expect(host.textContent).toBe('')
  })
})

describe('the switch on the call screen', () => {
  it('is not shown by a service that cannot do it, nor outside a call', async () => {
    await render(<ChatVoiceOnlyYou />)
    expect(host.textContent).toBe('')
    await say({ state: 'off', why: '' })
    expect(toggle()).not.toBeNull()
    await act(async () => useChatVoiceStore.setState({ phase: 'ended' }))
    expect(host.textContent).toBe('')
  })

  it('shows what the service says, and in Normal that it is for Listen turns', async () => {
    await render(<ChatVoiceOnlyYou />)
    await say({ state: 'on', why: '' })
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    expect(host.textContent).toContain('Hands-free follows')
    await act(async () => useChatVoiceTalkStore.setState({ mode: 'listen-done' }))
    expect(host.textContent).toBe('Only your words')
  })

  it('a tap without a sample opens the recording, a remembered choice does not', async () => {
    await say({ state: 'off', why: 'no_sample' })
    expect(useOnlyYouStore.getState().recording).toBe(false)
    useOnlyYouStore.setState({ asked: true })
    await say({ state: 'off', why: 'no_sample' })
    expect(useOnlyYouStore.getState().recording).toBe(true)
  })

  it('says that this microphone has no recording, only to who has it switched on', async () => {
    await render(<ChatVoiceOnlyYou />)
    await say({ state: 'off', why: 'no_sample' })
    expect(host.textContent).toBe('Only your words')
    await act(async () => useChatVoiceStore.setState({ settings: { ownVoice: 'on' } }))
    expect(host.textContent).toContain('no recording of you on this microphone yet')
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(useOnlyYouStore.getState().recording).toBe(false)
  })

  it('says how a turn went until the next one', async () => {
    useChatVoiceTalkStore.setState({ mode: 'listen-done' })
    await render(<ChatVoiceOnlyYou />)
    await say({ state: 'on', why: '' })
    await say({ heard: 0, leftOut: 2, unread: 0, failed: false })
    expect(host.textContent).toContain('nothing was sent')
    await say({ heard: 1, leftOut: 0, unread: 1, failed: false })
    expect(host.textContent).toContain('no words')
    await say({ heard: 1, leftOut: 0, unread: 0, failed: true })
    expect(host.textContent).toContain('everyone was heard')
    await say({ heard: 1, leftOut: 1, unread: 0, failed: false })
    expect(host.textContent).toBe('Only your words')
    await say({ state: 'off', why: 'error' })
    expect(host.textContent).toContain('could not start')
  })
})

describe('the call', () => {
  const sent: [string, unknown][] = []
  const open: boolean[] = []
  const connection = {
    send: (kind: string, data: unknown) => sent.push([kind, data]),
    setOpen: (on: boolean) => open.push(on),
    tone: () => {}
  } as unknown as ChatVoiceConnection

  afterEach(() => {
    unbindTalk()
    sent.length = open.length = 0
  })

  it('is told at once, and the choice is remembered with no need to reconnect', () => {
    const both = changeOnlyYou(connection, true, { settings: { vad: 'x' }, callSettings: {} })
    expect(sent).toEqual([['only_your_words', { on: true }]])
    expect(both).toEqual({
      settings: { vad: 'x', ownVoice: 'on' },
      callSettings: { ownVoice: 'on' }
    })
    expect(useOnlyYouStore.getState().asked).toBe(true)
    expect(changeOnlyYou(null, false, both).settings).toEqual({ vad: 'x' })
    expect(sent).toHaveLength(1)
  })

  it('does not hear the reading of the sample', () => {
    bindTalk(connection, () => ({ muted: false, panel: null }))
    holdMicrophone(true)
    holdMicrophone(false)
    expect(open.slice(-3)).toEqual([true, false, true])
  })

  it('what the service said before the page was ready is kept, and gone after the call', () => {
    takeOwnVoiceMessage({ type: 'own_words', state: 'on' })
    bindTalk(connection, () => ({ muted: false, panel: null }))
    expect(useOnlyYouStore.getState().known).toBe(true)
    unbindTalk()
    expect(useOnlyYouStore.getState().known).toBe(false)
  })
})
