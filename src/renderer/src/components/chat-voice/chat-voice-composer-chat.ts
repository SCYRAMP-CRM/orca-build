// What a chat tells the talk button in its own message box, and how the call names that chat.
import { createContext } from 'react'
import { useAppStore } from '@/store'
import { readLiveTabLabel } from '@/store/keyed-subscriptions/live-tab-title-store'
import { readStructuredChatTabName } from '@/runtime/native-chat/naming/structured-chat-tab-name'
import { defaultAgentChatLabel } from '../../../../shared/agent-session/conversation-naming/agent-session-chat-label'
import type { AgentType } from '../../../../shared/agent-status/contracts/agent-status-types'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { ChatVoiceChat } from './chat-voice-commands'

export type ChatVoiceComposerChat = {
  sessionId: string
  target: RuntimeClientTarget
  agent: AgentType
  tabId: string
  worktreeId: string | null
  bot: { hostId: string; id: string; name: string } | null
  visible: boolean
}

export const ChatVoiceComposerContext = createContext<ChatVoiceComposerChat | null>(null)

/** The bot's name, else the name the chat's tab shows. */
function chatTitle(chat: ChatVoiceComposerChat): string {
  if (chat.bot) {
    return chat.bot.name
  }
  const state = useAppStore.getState()
  const tab = chat.worktreeId
    ? state.unifiedTabsByWorktree[chat.worktreeId]?.find((entry) => entry.id === chat.tabId)
    : undefined
  if (!tab) {
    return defaultAgentChatLabel(chat.agent)
  }
  const label = readLiveTabLabel(tab.id, tab.label)
  return readStructuredChatTabName(label === tab.label ? tab : { ...tab, label }, state)
}

export function chatVoiceChatOf(chat: ChatVoiceComposerChat): ChatVoiceChat {
  return {
    sessionId: chat.sessionId,
    target: chat.target,
    agent: chat.agent,
    title: chatTitle(chat),
    tabId: chat.tabId,
    worktreeId: chat.worktreeId
  }
}
