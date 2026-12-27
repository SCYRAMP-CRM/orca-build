// A rename of a Home chat is also that Home's name, so "Home 2 (name)" reads the same wherever the
// rename came from (the menu, the tab, or an agent's rename_chat); the number never changes.
import { botOfHomeWorkspace } from '../../../../../../shared/bots/bot-homes'
import { normalizeHomePrefix, HOME_PREFIX_LIMIT } from '../../../../../../shared/agents/home-prefix'
import { readAgentSessionRecordStore } from '../../../../orchestration/addressing/session-lineage/structured-session-lineage'
import { createCanonicalOrcaSessionResolver } from '../../../../orchestration/addressing/session-lineage/canonical-orca-session-id'
import { isOrcaSessionId } from '../../../../../../shared/agent-session/identity/orca-session-address'
import type { RpcContext } from '../../../core'

export async function nameHomeFromRename(
  ctx: RpcContext,
  sessionId: string,
  name: string
): Promise<void> {
  try {
    const prefix = normalizeHomePrefix(Array.from(name.trim()).slice(0, HOME_PREFIX_LIMIT).join(''))
    const store = readAgentSessionRecordStore()
    const bot = botOfHomeWorkspace(
      ctx.runtime.bots.list(),
      store?.getRecord(sessionId)?.location.workspaceId
    )
    if (!prefix || !bot) {
      return
    }
    const root = isOrcaSessionId(sessionId)
      ? createCanonicalOrcaSessionResolver(store)(sessionId)
      : sessionId
    const { run } = await import('../../agents/agents-method-support')
    const named = await run(ctx, async (service, actor) => {
      for (const chatId of new Set([sessionId, root])) {
        if ((await service.homeDisplays(actor, bot.id, [chatId])).has(chatId)) {
          await service.setHomePrefix(actor, { instanceId: bot.id, chatId, prefix })
          return true
        }
      }
      return false
    })
    if (named) {
      ctx.runtime.notifyBotsChanged({ botIds: [bot.id], kinds: ['chats'] })
    }
  } catch {
    // The chat's own name is already saved; the Home name follows on the next rename.
  }
}
