import { useEffect } from 'react'
import { create } from 'zustand'
import { useBots } from '@/lib/bot-catalog'
import { botRefKey } from '@/lib/bot-hosts'
import { useBotChatTree } from '../bots/use-bot-chat-tree'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'

export type DirectoryEntry = { bot: Bot; chat: BotChatTreeChat }

type DirectoryState = {
  /** Every chat of every agent this window knows, by the session that runs it (a /clear moves it: both ids are keys). */
  bySession: Record<string, DirectoryEntry>
  /** Which sessions each agent put in, so its next read replaces only its own. */
  keysByBot: Record<string, string[]>
  setBot: (botKey: string, bot: Bot, chats: readonly BotChatTreeChat[]) => void
  dropBot: (botKey: string) => void
}

export const useLayoutChatDirectory = create<DirectoryState>((set) => ({
  bySession: {},
  keysByBot: {},
  setBot: (botKey, bot, chats) =>
    set((state) => {
      const bySession = { ...state.bySession }
      for (const key of state.keysByBot[botKey] ?? []) {
        delete bySession[key]
      }
      const keys: string[] = []
      for (const chat of chats) {
        for (const id of [chat.chatId, chat.liveSessionId]) {
          if (id) {
            bySession[id] = { bot, chat }
            keys.push(id)
          }
        }
      }
      return { bySession, keysByBot: { ...state.keysByBot, [botKey]: keys } }
    }),
  dropBot: (botKey) =>
    set((state) => {
      const bySession = { ...state.bySession }
      for (const key of state.keysByBot[botKey] ?? []) {
        delete bySession[key]
      }
      const keysByBot = { ...state.keysByBot }
      delete keysByBot[botKey]
      return { bySession, keysByBot }
    })
}))

function BotChatsFeeder({ bot }: { bot: Bot }): null {
  const tree = useBotChatTree(bot)
  const key = botRefKey(bot)
  useEffect(() => {
    useLayoutChatDirectory.getState().setBot(key, bot, tree.chats)
  }, [key, bot, tree.chats])
  useEffect(() => () => useLayoutChatDirectory.getState().dropBot(key), [key])
  return null
}

/**
 * Reads each agent's chat list (the same shared read the sidebar uses, so nothing is asked twice) into one directory,
 * so a tab can name any chat the sidebar names: Home chats with their rename, Floor leads, Floor chats.
 */
export function LayoutChatDirectoryFeeders(): React.JSX.Element {
  const bots = useBots(true)
  return (
    <>
      {bots.map((bot) => (
        <BotChatsFeeder key={botRefKey(bot)} bot={bot} />
      ))}
    </>
  )
}
