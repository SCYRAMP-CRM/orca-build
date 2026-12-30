import type { Bot } from '../../../shared/bot-types'

/** Keep the dedicated Assistant outside Home and Floor lists. */
export function listedRows<T extends { chatId: string }>(
  rows: readonly T[],
  hidden: ReadonlySet<string>,
  bot: Bot,
  rootOf: (sessionId: string) => string
): T[] {
  const own = bot.assistantChat && rootOf(bot.assistantChat.sessionId)
  return rows.filter((row) => !hidden.has(row.chatId) && row.chatId !== own)
}

/** An unused Assistant is no one's New chat. */
export function notTheAssistant(
  bot: Bot,
  reusable: (chatId: string) => boolean
): (chatId: string) => boolean {
  return (id) => id !== bot.assistantChat?.sessionId && reusable(id)
}
