// The call inside the chat, with made-up chats and no microphone (item 358): the chat's real message list and message box,
// the spoken lines among its rows, and (later) the call bar.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type {
  NativeChatBlock,
  NativeChatMessage
} from '../../../../../shared/native-chat/native-chat-types'
import {
  NATIVE_CHAT_APPEARANCE_ROOT_CLASS,
  nativeChatAppearanceStyle
} from '../../native-chat/appearance/native-chat-appearance-style'
import { NativeChatMessageList } from '../../native-chat/NativeChatMessageList'
import type { NativeChatLiveSession } from '../../native-chat/session/terminal/read/native-chat-live-session-contract'
import { RealComposer } from '../../native-chat/tools/tasks/dock/worker-dock-stack-fixture'
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceTalkStore } from '../chat-voice-button-mode'
import { ChatVoiceComposerContext } from '../chat-voice-composer-chat'
import type { ChatVoiceChat } from '../chat-voice-commands'
import { useChatVoiceStore } from '../chat-voice-store'
import { ChatVoiceCallBar } from './ChatVoiceCallBar'
import { useShowCallStore } from './chat-voice-in-chat-store'

const SESSION = 'fixture-orders'
const base = Date.parse('2026-12-28T16:31:00Z')
const at = (seconds: number): number => base + seconds * 1000
const text = (value: string): NativeChatBlock => ({ type: 'text', text: value })
const message = (
  id: string,
  role: NativeChatMessage['role'],
  seconds: number,
  blocks: NativeChatBlock[]
): NativeChatMessage => ({ id, role, timestamp: at(seconds), source: 'transcript', blocks })

const messages: NativeChatMessage[] = [
  message('u1', 'user', 3, [text('Can you check why the orders page is slow?')]),
  message('a1', 'assistant', 20, [
    text(
      'The page waits for every review before it shows anything. Loading the reviews afterwards fixes it.'
    )
  ]),
  message('u2', 'user', 155, [text('Yes, but keep the star rating at the top.')]),
  message('t1', 'assistant', 170, [
    { type: 'tool-call', name: 'Read', input: { file_path: 'src/pages/OrdersPage.tsx' } }
  ]),
  message('u3', 'user', 300, [text('Now do the same for the invoices page.')]),
  message('a2', 'assistant', 340, [
    text(
      'Done. The page shows at once and the reviews fill in after it. The stars stay at the top.'
    )
  ])
]

const turns: ChatVoiceTurn[] = [
  { who: 'you', at: 2.4 + base / 1000, text: 'Can you check why the orders page is slow?' },
  {
    who: 'sent',
    at: 3 + base / 1000,
    text: 'Can you check why the orders page is slow?',
    messageId: 'u1'
  },
  { who: 'voice', at: 3.5 + base / 1000, text: 'Passing it on.' },
  {
    who: 'voice',
    at: 60 + base / 1000,
    text: 'It waits for all the reviews first. I can load them afterwards. Shall I?'
  },
  { who: 'you', at: 150 + base / 1000, text: 'yes but uh keep the stars at the top' },
  {
    who: 'sent',
    at: 155 + base / 1000,
    text: 'Yes, but keep the star rating at the top.',
    messageId: 'u2'
  },
  { who: 'you', at: 240 + base / 1000, text: 'How is it going?' },
  {
    who: 'voice',
    at: 242 + base / 1000,
    text: 'It is still editing the page. I will tell you when it is done.'
  },
  {
    who: 'voice',
    at: 350 + base / 1000,
    text: 'Done. The page shows at once now, with the stars still at the top.'
  },
  { who: 'note', at: 352 + base / 1000, text: 'Call ended', ended: 252 }
]

const chat: ChatVoiceChat = {
  sessionId: SESSION,
  target: { kind: 'local' },
  agent: 'claude',
  title: 'Orders page'
}

type Call = {
  status?: 'listening' | 'thinking' | 'speaking'
  mode?: 'normal' | 'listen-done'
  listening?: boolean
  muted?: boolean
  paused?: boolean
  asked?: string | null
  cancel?: boolean
  notice?: string | null
  /** Keep only the lines up to now, as in the middle of the call. */
  during?: boolean
}

function seed(call: Call | null): void {
  useShowCallStore.setState({ mode: 'chat' })
  const during = call?.during === true
  useChatVoiceStore.setState({
    history: {
      [`local:${SESSION}`]: during ? turns.filter((turn) => !turn.ended).slice(0, -1) : turns
    },
    ...(call
      ? {
          chat,
          phase: 'live' as const,
          muted: call.muted ?? false,
          paused: call.paused ?? false,
          notice: call.notice ?? null,
          startedAt: Date.now() - 192_000,
          panel: {
            status: call.status ?? 'listening',
            tasks: [],
            records: [],
            lines: [],
            cancel: call.cancel ?? false,
            asked: call.asked ?? null,
            waitingToSay: 0,
            notesOff: false,
            mode: call.mode ?? 'normal'
          }
        }
      : { chat: null, phase: 'idle' as const })
  })
  useChatVoiceTalkStore.setState({
    mode: call?.mode ?? 'normal',
    modeKnown: true,
    listening: call?.listening ?? false,
    talkNote: null
  })
}

function List({ height }: { height: number }): React.JSX.Element {
  const session: NativeChatLiveSession = {
    agent: 'claude',
    sessionId: SESSION,
    status: 'ready',
    readPhase: 'ready',
    hasMore: false,
    loadingEarlier: false,
    olderHistoryGeneration: 0,
    loadEarlier: async () => 'applied',
    messages
  }
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  return (
    <div
      data-native-chat-root=""
      className={`${NATIVE_CHAT_APPEARANCE_ROOT_CLASS} flex flex-col bg-chat-pane`}
      style={{ ...nativeChatAppearanceStyle({ theme }), height }}
    >
      <NativeChatMessageList session={session} isWorking={false} expandSignal={false} />
      <ChatVoiceComposerContext
        value={{
          sessionId: SESSION,
          target: { kind: 'local' },
          agent: 'claude',
          tabId: 'tab',
          worktreeId: null,
          bot: null,
          visible: true
        }}
      >
        <ChatVoiceCallBar />
        <div className="px-3 pb-3">
          <RealComposer />
        </div>
      </ChatVoiceComposerContext>
    </div>
  )
}

const scene = (
  width: number,
  height: number,
  call: Call | null = null,
  more: boolean | 'settings' = false
) =>
  defineFixture({
    width,
    setup: () => seed(call),
    render: () => <List height={height} />,
    interact: more
      ? async (frame) => {
          frame.querySelector<HTMLElement>('[data-chat-voice-more]')?.click()
          if (more === 'settings') {
            await new Promise((resolve) => setTimeout(resolve, 300))
            document.querySelector<HTMLElement>('[data-chat-voice-gear]')?.click()
          }
        }
      : undefined
  })

/** The call after it ended: the spoken lines stay among the chat's rows. */
export const afterCall390 = scene(390, 760)
export const afterCall820 = scene(820, 720)
export const afterCall1440 = scene(1440, 720)

/** During the call: the bar on top of the message box, hearing the owner. */
export const hearing390 = scene(390, 760, { during: true })
export const hearing820 = scene(820, 720, { during: true })
export const hearing1440 = scene(1440, 720, { during: true })
export const speaking390 = scene(390, 760, { during: true, status: 'speaking' })
export const listenDone390 = scene(390, 760, { during: true, mode: 'listen-done', listening: true })
export const waiting390 = scene(390, 760, {
  during: true,
  asked: 'Can I run the tests? Say yes or no.',
  cancel: true
})
export const paused390 = scene(390, 760, { during: true, paused: true, muted: true })
export const error390 = scene(390, 760, {
  during: true,
  notice: 'The browser did not allow the microphone.'
})
export const more390 = scene(390, 760, { during: true }, true)
export const more820 = scene(820, 720, { during: true }, true)
export const settings390 = scene(390, 760, { during: true }, 'settings')
