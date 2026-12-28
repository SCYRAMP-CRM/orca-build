// What a chat tells the talk button in its own message box, and how the call names that chat.
import { createContext } from 'react'
import { useAppStore } from '@/store'
import { findWorktreeById } from '@/store/github/refresh/worktree-refresh'
import { plainChatName } from './chat-voice-plain-title'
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

/** The bot's name; for any other chat the name the sidebar shows for its workspace (else its Floor), never its tab's label. */
function chatTitle(chat: ChatVoiceComposerChat): string {
  if (chat.bot) {
    return chat.bot.name
  }
  const state = useAppStore.getState()
  const worktree = chat.worktreeId ? findWorktreeById(state, chat.worktreeId) : null
  const floor = worktree?.repoId
    ? state.repos.find((repo) => repo.id === worktree.repoId)
    : undefined
  return plainChatName({ workspaceName: worktree?.displayName, floorName: floor?.displayName })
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
