// The Assistant's hidden workspace belongs to its bot, as a Floor chat's does: registered whenever the
// bot is read, saved when it is made, and torn down with the bot.
import type { Bot } from '../../shared/bot-types'
import { registerBotSatelliteWorkspace } from '../../shared/bots/bot-homes'
import type { FolderWorkspace } from '../../shared/folder-workspaces/folder-workspace-types'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import type { BotControllerDependencies } from './bot-controller'
import { persistBotStore, requireBotStore, requireStoredBot } from './bot-controller-store'

type Place = NonNullable<Bot['assistantChat']>

function register(botId: string, place: Place | undefined): void {
  if (place) {
    registerBotSatelliteWorkspace(botId, folderWorkspaceKey(place.folderWorkspaceId))
  }
}

/** The bots as the store holds them, their Assistants' workspaces known. */
export function withAssistantWorkspaces(bots: Bot[]): Bot[] {
  bots.forEach((bot) => register(bot.id, bot.assistantChat))
  return bots
}

/** Not a user edit: names the Assistant's chat and workspace (bot-assistant-chat.ts). */
export async function saveAssistantChat(
  deps: BotControllerDependencies,
  botId: string,
  assistantChat: Place
): Promise<void> {
  const store = requireBotStore(deps.getStore())
  store.saveBot({ ...requireStoredBot(store, botId), assistantChat, updatedAt: Date.now() })
  await persistBotStore(store)
  register(botId, assistantChat)
  deps.notifyBotsWritten(true)
}

/** With its bot, the Assistant's workspace goes; its folder too when the bot's does. */
export async function deleteAssistantWorkspace(
  deps: BotControllerDependencies,
  bot: Bot,
  workspaces: readonly FolderWorkspace[],
  deleteFolder: boolean | undefined
): Promise<void> {
  const own = workspaces.find((entry) => entry.id === bot.assistantChat?.folderWorkspaceId)
  if (own) {
    await deps.deleteFolderWorkspace(own.id)
    if (deleteFolder && own.folderPath) {
      await deps.filesystem.removeTree(own.folderPath)
    }
  }
}
