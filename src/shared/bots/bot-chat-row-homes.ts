import { homeDisplayName, homeNumber, type HomeDisplay } from '../agents/home-prefix'
import type { BotChatRow } from './bot-chat-row'

/** A Home's one title in the chat list, as the sidebar shows it: "Home N (name)", else "Home N" once
 *  there is more than one open Home. A lone unnamed Home keeps the title it had. */
export function botChatRowsWithHomes(
  rows: BotChatRow[],
  displays: ReadonlyMap<string, HomeDisplay>
): BotChatRow[] {
  const open = rows.filter((row) => displays.has(row.id) && !row.closed).length
  return rows.map((row) => {
    const homeDisplay = displays.get(row.id)
    if (!homeDisplay) {
      return row
    }
    const title = homeDisplay.prefix
      ? homeDisplayName(homeDisplay, '')
      : open > 1
        ? homeNumber(homeDisplay.ordinal)
        : row.title
    return { ...row, title, homeDisplay }
  })
}
