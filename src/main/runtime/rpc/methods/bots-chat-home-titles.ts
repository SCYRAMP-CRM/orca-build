import type { Bot } from '../../../../shared/bot-types'
import type { BotChatRow } from '../../../../shared/bots/bot-chat-row'
import { botChatRowsWithHomes } from '../../../../shared/bots/bot-chat-row-homes'
import { botShareScopeOf } from '../../../bots/team-share/bot-share-chats'
import type { RpcContext } from '../core'

/** A Home's one title in the list, as the sidebar shows it: "Home N (name)", else "Home N" once
 *  there is more than one Home. Only the viewer's own labels; a failed read leaves the rows as read. */
export async function withHomeTitles(
  context: RpcContext,
  bot: Pick<Bot, 'id'>,
  rows: BotChatRow[]
): Promise<BotChatRow[]> {
  if (rows.length === 0 || botShareScopeOf(context)) {
    return rows
  }
  const { usesAgents } = await import('../../../agents/agents-host')
  // A host that never used Agents opens no Agents store just to list chats.
  if (!(await usesAgents(context.runtime).catch(() => false))) {
    return rows
  }
  const { run } = await import('./agents/agents-method-support')
  const displays = await run(context, (service, actor) =>
    service.homeDisplays(
      actor,
      bot.id,
      rows.map((row) => row.id)
    )
  ).catch(() => null)
  if (!displays?.size) {
    return rows
  }
  return botChatRowsWithHomes(rows, displays)
}
