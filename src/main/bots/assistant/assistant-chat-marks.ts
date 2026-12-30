// The Assistant's chat is listed with no chats (assistant-chat-rows.ts), so its own sidebar row gets
// its working and unread marks here, read the way a Home row's are.
import type { BotAssistantMarks } from '../../../shared/bots/bot-chat-tree'
import type { BotChatHostFacts } from '../../../shared/bots/bot-chat-tree-model'
import type { Bot } from '../../../shared/bot-types'
import type { BotChatBaseBuild, BotChatBaseChat, BotChatInputs } from '../bot-chat-tree-base'
import { overlayBotChats } from '../bot-chat-tree-overlay'

/** The listed rows' facts, and the Assistant's marks read from the same live state. */
export function overlayWithAssistant(
  bot: Pick<Bot, 'assistantChat'>,
  build: Pick<BotChatBaseBuild, 'chats' | 'rootOf'>,
  rows: readonly BotChatBaseChat[],
  inputs: BotChatInputs,
  live: Parameters<typeof overlayBotChats>[2]
): { chats: BotChatHostFacts[]; assistant: BotAssistantMarks | undefined } {
  return {
    chats: overlayBotChats(rows, inputs, live),
    assistant: assistantMarks(bot, build, inputs, live)
  }
}

function assistantMarks(
  bot: Pick<Bot, 'assistantChat'>,
  build: Pick<BotChatBaseBuild, 'chats' | 'rootOf'>,
  inputs: BotChatInputs,
  live: Parameters<typeof overlayBotChats>[2]
): BotAssistantMarks | undefined {
  const own = bot.assistantChat && build.chats.get(build.rootOf(bot.assistantChat.sessionId))
  if (!own) {
    return undefined
  }
  // Not `empty` and with no terminal runs: this one chat's facts, whether or not it has said anything.
  const [facts] = overlayBotChats([{ ...own, empty: false }], { ...inputs, runs: [] }, live)
  const { chatId, liveSessionId, lastActiveAt, unread, turnDone } = facts!
  return {
    chatId,
    live: facts!.live,
    ...(liveSessionId ? { liveSessionId } : {}),
    lastActiveAt,
    unread,
    ...(turnDone ? { turnDone } : {})
  }
}
