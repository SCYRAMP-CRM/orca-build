import { homeDisplayName, homeNumber } from '../../../../shared/agents/home-prefix'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'

/** A Home's one title: "Home N (name)", or "Home N" when unnamed. Null for any other chat, and for an
 *  agent's only Home before it has numbered Homes, which keeps its plain name. */
export function homeChatTitle(chat: BotChatTreeChat): string | null {
  const source = chat.agentChat
  if (chat.homeDisplay?.prefix) {
    return homeDisplayName(chat.homeDisplay, chat.title)
  }
  return source?.role === 'home' ? homeNumber(chat.homeDisplay?.ordinal ?? source.ordinal) : null
}

/** The title a Home's tab shows, by the session it runs; null for any other session. */
export function homeTabTitle(
  chats: readonly BotChatTreeChat[],
  sessionId: string | null
): string | null {
  const chat = sessionId
    ? chats.find((entry) => entry.chatId === sessionId || entry.liveSessionId === sessionId)
    : undefined
  return chat && !chat.closed ? homeChatTitle(chat) : null
}
