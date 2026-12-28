// The voice panel in Normal and in Listen and Done, at the three widths the owner uses (phone, tablet, desktop).
import { defineFixture } from '../../component-fixtures/component-fixture'
import { ChatVoiceFloatingOrb } from './ChatVoiceFloatingOrb'
import { ChatVoicePanel } from './ChatVoicePanel'
import { useChatVoiceTalkStore } from './chat-voice-button-mode'
import type { ChatVoiceChat } from './chat-voice-commands'
import { forgetOnlyYou, useOnlyYouStore, type OnlyYou } from './chat-voice-own-voice'
import { useChatVoiceStore } from './chat-voice-store'

const chat: ChatVoiceChat = {
  sessionId: 'fixture',
  target: { kind: 'local' },
  agent: 'claude',
  title: 'Voice settings work'
}

type Look = {
  mode: 'normal' | 'listen-done'
  listening?: boolean
  note?: 'mode' | null
  muted?: boolean
  /** Only your words, as the service of this call says it. */
  onlyYou?: Partial<OnlyYou>
}

function seed({ mode, listening = false, note = null, muted = false, onlyYou }: Look): void {
  useChatVoiceStore.setState({
    chat,
    phase: 'live',
    muted,
    startedAt: Date.now() - 83_000,
    settings: onlyYou ? { ownVoice: 'on' } : {},
    callSettings: onlyYou ? { ownVoice: 'on' } : {},
    panel: {
      status: 'listening',
      tasks: [],
      records: [],
      lines: [],
      cancel: false,
      asked: null,
      waitingToSay: 0,
      notesOff: false,
      mode
    }
  })
  useChatVoiceTalkStore.setState({ mode, modeKnown: true, listening, talkNote: note })
  forgetOnlyYou()
  useOnlyYouStore.setState({ known: true, ...onlyYou })
  // The service's options, as it answers them.
  window.fetch = (async () =>
    new Response(
      JSON.stringify({
        available: true,
        enrolled: onlyYou?.on === true,
        needSeconds: 8,
        groups: [
          {
            id: 'vad',
            label: 'Voice detection',
            default: 'silero-default',
            choices: [{ id: 'silero-default', label: 'Silero, Pipecat default' }]
          }
        ],
        features: ['modes']
      })
    )) as typeof window.fetch
}

const frame = (child: React.ReactNode) => (
  // A transformed box makes the panel's fixed position relative to this frame.
  <div style={{ transform: 'translateZ(0)', height: 640 }} className="relative bg-background">
    {child}
  </div>
)

const make = (width: number, look: Look, settings = false) =>
  defineFixture({
    width,
    setup: () => seed(look),
    render: () => frame(<ChatVoicePanel chat={chat} />),
    interact: (root) => {
      if (settings) {
        root.querySelector<HTMLElement>('[data-chat-voice-gear]')?.click()
      }
    }
  })

const normal: Look = { mode: 'normal' }
const closed: Look = { mode: 'listen-done' }
const listening: Look = { mode: 'listen-done', listening: true }
const manual: Look = { mode: 'normal', listening: true }
const changed: Look = { mode: 'normal', note: 'mode' }

export const phoneNormal = make(390, normal)
export const phoneNormalManualTurn = make(390, manual)
export const phoneNormalMuted = make(390, { mode: 'normal', muted: true })
export const phoneModeChanged = make(390, changed)
export const phoneListenDoneClosed = make(390, closed)
export const phoneListenDoneListening = make(390, listening)
export const phoneSettings = make(390, normal, true)
export const tabletNormal = make(820, normal)
export const tabletListenDoneClosed = make(820, closed)
export const tabletListenDoneListening = make(820, listening)
export const tabletSettings = make(820, normal, true)
export const desktopNormal = make(1440, normal)
export const desktopNormalManualTurn = make(1440, manual)
export const desktopListenDoneClosed = make(1440, closed)
export const desktopListenDoneListening = make(1440, listening)
export const desktopSettings = make(1440, normal, true)

// Only your words: on in both modes, the recording it opens, and a turn with nothing of the owner in it.
const on = { on: true }
export const phoneOnlyYouNormal = make(390, { mode: 'normal', onlyYou: on })
export const phoneOnlyYouListenDone = make(390, { mode: 'listen-done', onlyYou: on })
export const phoneOnlyYouNobody = make(390, {
  mode: 'listen-done',
  onlyYou: { on: true, nobody: true }
})
const other = { on: false, why: 'no_sample' }
export const phoneOnlyYouOtherMicrophone = make(390, { mode: 'normal', onlyYou: other })
export const desktopOnlyYouOtherMicrophone = make(1440, { mode: 'normal', onlyYou: other })
export const phoneOnlyYouRecording = make(390, { mode: 'normal', onlyYou: { recording: true } })
export const phoneOnlyYouSettings = make(390, { mode: 'normal', onlyYou: on }, true)
export const tabletOnlyYouNormal = make(820, { mode: 'normal', onlyYou: on })
export const tabletOnlyYouRecording = make(820, { mode: 'normal', onlyYou: { recording: true } })
export const desktopOnlyYouNormal = make(1440, { mode: 'normal', onlyYou: on })
export const desktopOnlyYouListenDone = make(1440, { mode: 'listen-done', onlyYou: on })
export const desktopOnlyYouRecording = make(1440, { mode: 'normal', onlyYou: { recording: true } })

// The strip beside the orb while the panel is closed: Listen and Done carries the big button there, Normal nothing.
export const phoneOrbNormal = defineFixture({
  width: 390,
  setup: () => seed(normal),
  render: () => frame(<ChatVoiceFloatingOrb />)
})
export const phoneOrbListenDone = defineFixture({
  width: 390,
  setup: () => seed(closed),
  render: () => frame(<ChatVoiceFloatingOrb />)
})
export const phoneOrbListening = defineFixture({
  width: 390,
  setup: () => seed(listening),
  render: () => frame(<ChatVoiceFloatingOrb />)
})
