// A long chat for the call shown in the chat (item 358): 2,000 messages with 200 spoken lines, paging older messages in as the
// reader scrolls up. `?voice=off` draws the same chat with the call shown separately, to compare scrolling and paging.
import { useCallback, useState } from 'react'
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
import type { ChatVoiceTurn } from '../chat-voice-memory'
import { useChatVoiceStore } from '../chat-voice-store'
import { useShowCallStore } from './chat-voice-in-chat-store'

const SESSION = 'fixture-long'
const COUNT = 2000
const FIRST_PAGE = 400
const PAGE = 400
const end = Date.parse('2026-12-28T18:00:00Z')
const at = (index: number): number => end - (COUNT - index) * 30_000
const text = (value: string): NativeChatBlock => ({ type: 'text', text: value })

const messages: NativeChatMessage[] = Array.from({ length: COUNT }, (_, index) => ({
  id: `m${index}`,
  role: index % 2 === 0 ? 'user' : 'assistant',
  timestamp: at(index),
  source: 'transcript',
  blocks: [
    text(
      index % 2 === 0
        ? `Request ${index / 2 + 1}: check the parser change and run the gate.`
        : `Step ${(index - 1) / 2 + 1} is done. The parser keeps its tokens in order, the empty-input case has a test${index % 6 === 1 ? ', and the narrow layout still truncates titles before statuses, which reads well at 340px. The gate is running on the final change; once it reports I will commit, push and open the PR.' : '.'}`
    )
  ]
}))

// 200 lines: every tenth message has a spoken request (joined to its message by id) and the voice's reply after it.
const turns: ChatVoiceTurn[] = []
for (let index = 0; index < COUNT; index += 20) {
  const when = at(index) / 1000
  turns.push({
    who: 'you',
    at: when - 3,
    text: `please check the parser change number ${index / 20}`
  })
  turns.push({
    who: 'sent',
    at: when - 0.5,
    text: `Request ${index / 2 + 1}: check the parser change and run the gate.`,
    messageId: `m${index}`
  })
  turns.push({ who: 'voice', at: when + 40, text: `It is on it, number ${index / 20}.` })
  turns.push({ who: 'you', at: when + 70, text: `how is it going ${index / 20}` })
  turns.push({ who: 'voice', at: when + 72, text: `Still working, number ${index / 20}.` })
}
const spoken = turns.filter((turn) => turn.who !== 'sent')
console.info(`long fixture: ${messages.length} messages, ${spoken.length} spoken lines`)

function Long(): React.JSX.Element {
  const [start, setStart] = useState(COUNT - FIRST_PAGE)
  const loadEarlier = useCallback(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80))
    setStart((current) => Math.max(0, current - PAGE))
    return 'applied' as const
  }, [])
  const session: NativeChatLiveSession = {
    agent: 'claude',
    sessionId: SESSION,
    status: 'ready',
    readPhase: 'ready',
    hasMore: start > 0,
    loadingEarlier: false,
    olderHistoryGeneration: 0,
    loadEarlier,
    messages: messages.slice(start)
  }
  const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  return (
    <div
      data-native-chat-root=""
      data-long-fixture=""
      className={`${NATIVE_CHAT_APPEARANCE_ROOT_CLASS} flex flex-col bg-chat-pane`}
      style={{ ...nativeChatAppearanceStyle({ theme }), height: 700 }}
    >
      <NativeChatMessageList session={session} isWorking={false} expandSignal={false} />
    </div>
  )
}

function seed(): void {
  const on = new URLSearchParams(window.location.search).get('voice') !== 'off'
  useShowCallStore.setState({ mode: on ? 'chat' : 'separate' })
  useChatVoiceStore.setState({ history: { [`local:${SESSION}`]: turns } })
}

export const longChat = defineFixture({ width: 820, setup: seed, render: () => <Long /> })
