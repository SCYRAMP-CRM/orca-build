// A bot's Assistant chat: a separate chat beside its Home, alone in its own hidden workspace, made
// the first time it is opened and reused after. Home chats and Floor leads are not touched by it.
import { randomUUID } from 'node:crypto'
import type { Bot } from '../../shared/bot-types'
import {
  BOT_ASSISTANT_CHAT_NAME,
  type BotAssistantPlace,
  isLeadBotName
} from '../../shared/bots/bot-assistant'
import { botHomeActsFor } from '../../shared/bots/bot-home-of'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { readAssistantSettings } from './bot-assistant-settings'
import { startBotSession } from './bot-session-start'
import { showBotSessionTab } from './bot-session-tab-show'
import { requireStructuredHost } from './bot-structured-host'

const queues = new Map<string, Promise<void>>()

/** One Assistant step at a time per bot, so two clicks never make two chats of one. */
export function inBotAssistantOrder<T>(botId: string, step: () => Promise<T>): Promise<T> {
  return runKeyedSerializedOperation(queues, botId, step)
}

/** Whether the owner has turned the Assistant on in Settings. */
export function assistantEnabled(): boolean {
  return readAssistantSettings().enabled
}

/** The bot an Assistant belongs to: its owner's Lead Bot, and no other. */
export function botForAssistant(runtime: OrcaRuntimeService, botId: string): Bot {
  runtime.bots.assertEnabled()
  const bot = runtime.bots.list().find((entry) => entry.id === botId)
  if (!bot) {
    throw new Error('bot_not_found')
  }
  if (bot.shareViewer) {
    throw new Error('bot_not_shared')
  }
  const leads = runtime.bots.list().filter((entry) => isLeadBotName(entry.name))
  if (leads.length !== 1 || leads[0].id !== bot.id) {
    throw new Error('assistant_only_for_lead_bot')
  }
  if (bot.agent !== 'claude') {
    throw new Error('assistant_needs_claude')
  }
  return bot
}

async function isAssistantPlaceUsable(
  runtime: OrcaRuntimeService,
  place: BotAssistantPlace
): Promise<boolean> {
  const { store } = (await requireStructuredHost(runtime)).deps
  const record = store.getConversation(place.sessionId)
  const folders = runtime.requireStore().getFolderWorkspaces?.() ?? []
  return Boolean(
    record &&
    !store.isSessionUnreadable(place.sessionId) &&
    record.location.workspaceId === folderWorkspaceKey(place.folderWorkspaceId) &&
    folders.some((workspace) => workspace.id === place.folderWorkspaceId)
  )
}

/** The Assistant, with its tab, made the first time. Refuses while the switch in Settings is off. */
export function openBotAssistantChat(
  runtime: OrcaRuntimeService,
  botId: string
): Promise<BotAssistantPlace & { workspaceId: string }> {
  return inBotAssistantOrder(botId, async () => {
    if (!assistantEnabled()) {
      throw new Error('assistant_off')
    }
    const bot = botForAssistant(runtime, botId)
    const saved = bot.assistantChat
    if (saved && (await isAssistantPlaceUsable(runtime, saved))) {
      await showBotSessionTab(
        runtime,
        { folderWorkspaceId: saved.folderWorkspaceId, agent: bot.agent },
        saved.sessionId
      )
      return { ...saved, workspaceId: folderWorkspaceKey(saved.folderWorkspaceId) }
    }
    const folders = runtime.requireStore().getFolderWorkspaces?.() ?? []
    const folderWorkspaceId =
      saved && folders.some((workspace) => workspace.id === saved.folderWorkspaceId)
        ? saved.folderWorkspaceId
        : (
            await runtime.bots.createGroupHome(
              `${bot.name} - ${BOT_ASSISTANT_CHAT_NAME}`,
              bot.agent
            )
          ).folderWorkspaceId
    const place = { sessionId: randomUUID(), folderWorkspaceId }
    // Saved before it starts: its first launch reads the record to know whose chat it is.
    await runtime.bots.setAssistantChat(bot.id, place)
    await startBotSession(runtime, bot, {
      sessionId: place.sessionId,
      actsFor: { actsFor: botHomeActsFor(bot, 'owner') },
      userConversationName: BOT_ASSISTANT_CHAT_NAME,
      workspaceSelector: `id:${folderWorkspaceKey(folderWorkspaceId)}`
    })
    return { ...place, workspaceId: folderWorkspaceKey(folderWorkspaceId) }
  })
}
