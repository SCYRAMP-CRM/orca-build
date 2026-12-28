import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useBots } from '@/lib/bot-catalog'
import { useLayoutChatDirectory } from './layout-chat-directory'
import { sidebarChatTitle } from '../bots/BotSidebarChatGroup'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { LayoutPaneRef } from './layout-model'
import { resolvePane } from './layout-chats'

/** What a tab of the layout shows about its chat: its name, the sidebar's own mark data, and whether it can be drawn. */
export type LayoutTabInfo = {
  status: 'ready' | 'loading' | 'missing'
  tab: (Tab & { contentType: 'agent-session' }) | null
  agent: NonNullable<Tab['agentSessionAgent']> | null
  bot: Bot | null
  chat: BotChatTreeChat | null
  /** The name on the tab, as plain text (also its accessible name and tooltip). */
  label: string
  /** The agent's name, drawn after the label only when the viewer has more than one agent. */
  agentName: string | null
}

const NO_TABS: readonly Tab[] = []
/** How long a chat whose workspace has not reported its tabs yet is shown as loading, before it counts as gone. */
const LOAD_GRACE_MS = 15000

/**
 * True for a few seconds while the chat is on its way: its workspace has not reported its tabs yet, or the agent list
 * knows the chat but this window has not got its tab (asked for, see ensure-layout-chat-tabs). Not yet "gone".
 */
export function useChatLoading(ref: LayoutPaneRef | null): boolean {
  const worktreeId = ref?.worktreeId ?? null
  const onItsWay = useAppStore((state) => {
    if (!ref || worktreeId === null) {
      return false
    }
    const tabs = state.unifiedTabsByWorktree[worktreeId]
    return tabs === undefined || resolvePane(ref, { [worktreeId]: tabs }).status !== 'ready'
  })
  const known = useLayoutChatDirectory((directory) => {
    const chat = ref ? directory.bySession[ref.sessionId]?.chat : undefined
    return chat !== undefined && !chat.closed
  })
  const unloadedWorkspace = useAppStore((state) =>
    worktreeId === null ? false : state.unifiedTabsByWorktree[worktreeId] === undefined
  )
  const waiting = onItsWay && (unloadedWorkspace || known)
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    setExpired(false)
    if (!waiting) {
      return
    }
    const timer = window.setTimeout(() => setExpired(true), LOAD_GRACE_MS)
    return () => window.clearTimeout(timer)
  }, [ref?.sessionId, worktreeId, waiting])
  return waiting && !expired
}

/** A chat's name on a tab: the sidebar's own ("Home 1 (name)", or the floor and lead for a Floor lead). */
export function layoutChatLabel(t: Translate, chat: BotChatTreeChat): string {
  const title = sidebarChatTitle(t, chat)
  const floor = chat.agentChat?.floorName
  return floor ? `${floor} · ${title}` : title
}

/**
 * One tab's data. The name is the one the sidebar shows for the same chat ("Home 1 (name)" for a named Home, the
 * floor and lead name for a Floor lead), so a rename follows by itself; a chat the agent catalog does not know falls
 * back to the name of its own workspace tab.
 */
export function useLayoutTabInfo(ref: LayoutPaneRef): LayoutTabInfo {
  const t = useTranslate()
  const tabs = useAppStore((state) => state.unifiedTabsByWorktree[ref.worktreeId]) ?? NO_TABS
  const resolved = useMemo(() => resolvePane(ref, { [ref.worktreeId]: tabs }), [ref, tabs])
  const tab = resolved.status === 'ready' ? resolved.tab : null
  // The agent list names every chat, whether or not this window has its tab yet.
  const entry = useLayoutChatDirectory((directory) => directory.bySession[ref.sessionId] ?? null)
  const bot = entry?.bot ?? null
  const chat = entry?.chat ?? null
  const botCount = useBots(bot !== null).length
  const loading = useChatLoading(ref)
  const known = chat !== null && !chat.closed
  if (!tab || resolved.status !== 'ready') {
    // Known to the agent list but its tab is not here yet: named, and "loading" for a while.
    return {
      status: loading ? 'loading' : 'missing',
      tab: null,
      agent: null,
      bot: known ? bot : null,
      chat: known ? chat : null,
      label: known
        ? layoutChatLabel(t, chat)
        : loading
          ? t('components.layoutPage.chatLoading', 'Loading…')
          : t('components.layoutPage.chatNotAvailableShort', 'Chat not available'),
      agentName: known && bot && botCount > 1 ? bot.name : null
    }
  }
  const own = (tab.customLabel ?? tab.label ?? '').trim()
  const label = chat ? layoutChatLabel(t, chat) : own
  return {
    status: 'ready',
    tab,
    agent: resolved.agent,
    bot,
    chat,
    label: label || t('components.layoutPage.untitledChat', 'Chat'),
    agentName: bot && botCount > 1 ? bot.name : null
  }
}
