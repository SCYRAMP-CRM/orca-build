import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { isLeadBotName } from '../../../../../shared/bots/bot-assistant'
import type { Bot } from '../../../../../shared/bot-types'
import { openBotChatTabIn } from '../bot-floor-chat-open'

/** The one bot an Assistant belongs to: the owner's Lead Bot that runs on Claude, or none. */
function assistantBotOf(bots: readonly Bot[]): Bot | null {
  const lead = bots.filter((bot) => isLeadBotName(bot.name))
  return lead.length === 1 && !lead[0].shareViewer && !lead[0].paused && lead[0].agent === 'claude'
    ? lead[0]
    : null
}

export async function openBotAssistant(
  target: RuntimeClientTarget,
  listed: readonly Bot[],
  /** No Lead Bot here can have the Assistant; a chat that fails to open has already said so. */
  onRefused?: () => void
): Promise<boolean> {
  // Web settings call the serving host as local, but its chat tabs carry the paired runtime ID.
  const { bots } = await callRuntimeRpc<{ bots: Bot[] }>(target, 'bots.list', {})
  const lead = assistantBotOf(bots)
  if (!lead) {
    onRefused?.()
    return false
  }
  const matches = listed.filter((bot) => bot.id === lead.id && !bot.shareViewer)
  const bot = assistantBotOf(matches)
  if (!bot) {
    return false
  }
  const place = await callRuntimeRpc<{ sessionId: string; folderWorkspaceId: string }>(
    target,
    'bots.assistantChat',
    { botId: bot.id }
  )
  return openBotChatTabIn(bot, place.sessionId, place.folderWorkspaceId)
}
