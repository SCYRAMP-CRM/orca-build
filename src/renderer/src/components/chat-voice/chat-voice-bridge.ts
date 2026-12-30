// The page is the bridge between the call and its chat: it reports what the chat is doing and carries
// out what the voice asks for. It holds the chat's read for as long as the call lasts, so the call
// keeps working when another chat is on screen.
import { useAppStore } from '@/store'
import { subscribeRuntimeHostContactRegained } from '@/runtime/hosts/connections/runtime-host-contact-regained'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { getStructuredAgentSessionReadOwner } from '@/components/native-chat/session/structured/read/structured-agent-session-read-owner'
import { noteStructuredAgentSessionFence } from '@/components/native-chat/session/structured/delivery/structured-agent-session-send-attempt'
import { chatVoiceSnapshot, type ChatVoiceSnapshot } from './chat-voice-snapshot'
import { chatVoiceKey } from './chat-voice-key'
import { listVoiceChats, watchVoiceChats } from './chat-voice-directory-live'
import {
  chatVoiceCommandPorts,
  runChatVoiceCommand,
  type ChatVoiceChat,
  type ChatVoiceCommand,
  type ChatVoiceCommandResult
} from './chat-voice-commands'

// Streaming text changes the chat many times a second; the voice needs it a few times at most.
const REPORT_DELAY_MS = 250
// And again every few seconds, in case a report was lost while the call was being set up.
const REPORT_EVERY_MS = 3000

export type ChatVoiceBridge = {
  report(): void
  perform(command: ChatVoiceCommand): Promise<ChatVoiceCommandResult>
  close(): void
}

export function openChatVoiceBridge(
  chat: ChatVoiceChat,
  onSnapshot: (snapshot: ChatVoiceSnapshot) => void
): ChatVoiceBridge {
  const { sessionId, target } = chat
  const owner = getStructuredAgentSessionReadOwner(sessionId, target)
  const feed = getStructuredAgentSessionStatusFeed(target)
  const state = () => owner.getSnapshot().state
  let soon: ReturnType<typeof setTimeout> | null = null
  let closed = false

  // A real snapshot refreshes the deadline. Quiet calls still report their state.
  let deadline: ReturnType<typeof setTimeout> | undefined
  const report = (): void => {
    if (closed) {
      return
    }
    clearTimeout(deadline)
    deadline = setTimeout(report, REPORT_EVERY_MS)
    const current = state()
    if (closed || current.epoch === null) {
      return
    }
    if (current.fence !== null) {
      noteStructuredAgentSessionFence(sessionId, current.fence)
    }
    onSnapshot(
      chatVoiceSnapshot(current, feed.getSnapshot().get(sessionId), chat, {
        key: chatVoiceKey(chat),
        chats: listVoiceChats()
      })
    )
  }
  const changed = (): void => {
    soon ??= setTimeout(() => {
      soon = null
      report()
    }, REPORT_DELAY_MS)
  }

  const releases = [
    owner.retain(),
    owner.activate({
      getState: useAppStore.getState,
      subscribeRetryNow: (retry) =>
        target.kind === 'environment'
          ? subscribeRuntimeHostContactRegained(target.environmentId, retry)
          : () => {}
    }),
    owner.subscribe(changed),
    feed.activate(),
    feed.subscribeSession(sessionId, changed),
    // A title or a state elsewhere changed: the voice is told in the next report.
    watchVoiceChats(changed)
  ]
  deadline = setTimeout(report, REPORT_EVERY_MS)
  const ports = chatVoiceCommandPorts(chat, state)

  return {
    report,
    perform: (command) => runChatVoiceCommand(chat, ports, command),
    close() {
      closed = true
      clearTimeout(deadline)
      if (soon) {
        clearTimeout(soon)
      }
      // Newest first: listeners go before the activations and the retain they rely on.
      for (const release of releases.toReversed()) {
        release()
      }
    }
  }
}
