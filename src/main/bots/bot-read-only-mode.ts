import { lazyChatRoot } from './assistant/assistant-session-root'
import type { BotLookAroundStore } from './bot-look-around-store'
import type { Bot } from '../../shared/bot-types'
import { isBotAssistantSession } from '../../shared/bots/bot-assistant'
import type { ReadOnlySessionMode } from './bot-look-around-policy'

// Only the dedicated CRM process calls this, before starting any host services.
let repliesOnly = false
export function restrictBotHostToReplies(): void {
  repliesOnly = true
}

export function botReadOnlyMode(
  store: Pick<BotLookAroundStore, 'botOfLook' | 'botOfTidyUp'>,
  sessionId: string,
  /** The host's bots: a bot's Assistant is held to its tool list whatever its switch says. */
  bots: readonly Pick<Bot, 'assistantChat'>[] = []
): ReadOnlySessionMode | null {
  if (repliesOnly) {
    return 'reply-only'
  }
  if (store.botOfLook(sessionId) !== null) {
    return 'look-around'
  }
  if (store.botOfTidyUp(sessionId) !== null) {
    return 'reply-only'
  }
  const canonical = lazyChatRoot()
  return bots.some((bot) => isBotAssistantSession(bot, sessionId, canonical)) ? 'assistant' : null
}
