import {
  acceptSidebarChatPress,
  newTabPress,
  type SidebarChatPress
} from './bot-sidebar-chat-press'
import { openBotChatTabIn } from './bot-floor-chat-open'
import { chatFolderId, useChatPlacement } from './sidebar-chat-machine'
import { openBotHomeTab } from '@/lib/bot-catalog'
import { openBotSession, openSatelliteChat } from './bot-session-open'
import type { RefObject } from 'react'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'

export function useSidebarChatAction(
  bot: Bot,
  chat: BotChatTreeChat,
  active: boolean,
  lastTouchRow: RefObject<string | null>,
  highlight: () => void
) {
  const folder = chatFolderId(bot, chat)
  const home = chat.agentChat
  // This exact stored Home row came from the host-scoped native chat registry.
  // Its backing folder may be absent from the general workspace list.
  const registeredHomeHost =
    folder && home?.role === 'home' && !home.main && home.workspaceId ? bot.hostId : undefined
  const placement = useChatPlacement(folder, registeredHomeHost)
  const machine = placement?.machine ?? null
  // A press only switches to the chat; only the chevron shows or hides its workers. Pressed while
  // its chat is already in front, it flashes that chat's pane so the press visibly lands.
  const newTab = newTabPress(bot, chat)
  const pressRow = (event: SidebarChatPress): void => {
    if (!acceptSidebarChatPress(lastTouchRow, chat, event)) {
      return
    }
    if (active) {
      highlight()
    }
    newTab.mark(event)
    if (
      chat.agentChat &&
      folder &&
      placement?.hostId.startsWith('runtime:') &&
      placement.hostId !== bot.hostId
    ) {
      void openBotChatTabIn({ hostId: placement.hostId }, chat.chatId, folder)
      return
    }
    if (openSatelliteChat(bot, chat)) {
      return
    }
    if (chat.origin === 'home') {
      void openBotHomeTab(bot)
    } else {
      openBotSession(bot, chat.chatId)
    }
  }

  return { machine, newTab, pressRow }
}
