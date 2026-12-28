// Tells the message box of one chat which session its talk button calls.
import { useMemo, type ReactNode } from 'react'
import { useBotChatOwner } from '../bots/use-bot-chat-identity'
import type { NativeChatStructuredViewProps } from '../native-chat/native-chat-view-types'
import { ChatVoiceComposerContext } from './chat-voice-composer-chat'

export function ChatVoiceComposerScope({
  pane,
  children
}: {
  pane: Pick<
    NativeChatStructuredViewProps,
    'sessionId' | 'target' | 'agent' | 'tabId' | 'isVisible'
  >
  children: ReactNode
}): React.JSX.Element {
  const { sessionId, target, agent, tabId, isVisible } = pane
  const { ownerWorktreeId, bot } = useBotChatOwner(pane)
  const botHostId = bot?.hostId
  const botId = bot?.id
  const botName = bot?.name
  const chat = useMemo(
    () => ({
      sessionId,
      target,
      agent,
      tabId,
      worktreeId: ownerWorktreeId ?? null,
      bot:
        botHostId !== undefined && botId !== undefined && botName !== undefined
          ? { hostId: botHostId, id: botId, name: botName }
          : null,
      visible: isVisible
    }),
    [sessionId, target, agent, tabId, ownerWorktreeId, botHostId, botId, botName, isVisible]
  )
  return <ChatVoiceComposerContext value={chat}>{children}</ChatVoiceComposerContext>
}
