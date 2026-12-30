// The owner's open chats for the Assistant's list (step 10): name, busy, waiting or idle, and the time of
// the last activity. No message text. Other people's chats are counted, not listed.
import type { AssistantLiveChat } from '../../../shared/bots/bot-assistant-live'
import type { BotChatRow } from '../../../shared/bots/bot-chat-row'
import type { Bot } from '../../../shared/bot-types'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { readBotChats } from '../../runtime/rpc/methods/bots-chats'
import { botTurns } from '../bot-automation-sessions'
import { requireStructuredHost } from '../bot-structured-host'
import { readAssistantBook } from './assistant-book'

/** Chats the owner may see, as the Assistant shows them. A chat that is not the owner's own Home or a
 *  chat of theirs (a teammate's Home) is counted only. `waiting`: an item of the chat needs the owner. */
export function liveChatsOf(
  bot: Pick<Bot, 'name'>,
  rows: readonly BotChatRow[],
  running: (id: string) => boolean,
  waitingChats: ReadonlySet<string>
): { chats: AssistantLiveChat[]; hidden: number } {
  let hidden = 0
  const chats: AssistantLiveChat[] = []
  for (const row of rows) {
    if (row.closed) {
      continue
    }
    if (row.homeOf !== undefined && row.homeOf !== 'owner') {
      hidden += 1
      continue
    }
    chats.push({
      id: row.id,
      bot: bot.name,
      name: row.homeDisplay ? (row.title ?? 'Home') : (row.title ?? 'Chat'),
      state: running(row.id) ? 'busy' : waitingChats.has(row.id) ? 'waiting' : 'idle',
      at: row.lastActivityAt
    })
  }
  return { chats, hidden }
}

export async function readLiveChats(
  runtime: OrcaRuntimeService,
  bots: readonly Bot[],
  waitingChats: ReadonlySet<string>
): Promise<{ chats: AssistantLiveChat[]; hidden: number }> {
  const all: AssistantLiveChat[] = []
  let hidden = 0
  for (const bot of bots) {
    try {
      const rows = await readBotChats(runtime, bot, null, true)
      const read = liveChatsOf(bot, rows, (id) => botTurns.running(id), waitingChats)
      all.push(...read.chats)
      hidden += read.hidden
    } catch {
      // A bot whose chats cannot be read shows none.
    }
  }
  return { chats: all.toSorted((a, b) => b.at - a.at).slice(0, 60), hidden }
}

/** Instances whose Home chat is no longer there (deleted): a job given to one has nobody. */
export async function goneInstances(runtime: OrcaRuntimeService): Promise<Set<string>> {
  const gone = new Set<string>()
  const ids = [...new Set(readAssistantBook().jobs.map((job) => job.instanceSessionId))]
  if (ids.length === 0) {
    return gone
  }
  try {
    const { store } = (await requireStructuredHost(runtime)).deps
    for (const id of ids) {
      const record = store.getConversation(id)
      if (!record || store.isSessionUnreadable(id)) {
        gone.add(id)
      }
    }
  } catch {
    // A store that cannot be read says nothing about a Home: none is called deleted.
    gone.clear()
  }
  return gone
}
