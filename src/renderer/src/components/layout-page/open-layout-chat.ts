import { useAppStore } from '@/store'
import type { LayoutPaneRef } from './layout-model'
import { resolvePane } from './layout-chats'

/** Shows a chat in the ordinary chat view: its workspace opens and its tab is the focused one. False when its tab is not loaded. */
export function showTabInApp(ref: LayoutPaneRef): boolean {
  const state = useAppStore.getState()
  const resolved = resolvePane(ref, {
    [ref.worktreeId]: state.unifiedTabsByWorktree[ref.worktreeId]
  })
  if (resolved.status !== 'ready') {
    return false
  }
  const tab = resolved.tab
  state.setActiveView('terminal')
  state.setActiveWorktree(ref.worktreeId, tab.executionHostId ?? undefined)
  state.focusGroup(ref.worktreeId, tab.groupId)
  state.activateTab(tab.id)
  state.setActiveTabType('agent-session', ref.worktreeId)
  return true
}

/**
 * "Open in new tab" (menu, Ctrl-click, middle-click, long press) says so just before it opens the chat the usual way;
 * the layout then adds a tab for that chat instead of replacing the tab in use. Only that chat counts, and only briefly.
 */
const NEW_TAB_INTENT_MS = 8000
let newTabIntent: { at: number; ids: readonly string[] } | null = null

export function markNextChatOpenInNewTab(
  bot: { chatSessionId?: string | null },
  chat: { chatId: string; liveSessionId?: string; origin: string },
  now: number = Date.now()
): void {
  // An agent's Home Chat opens by the agent's own session, which a placeholder row may not name yet.
  const ids = [chat.chatId, chat.liveSessionId, chat.origin === 'home' ? bot.chatSessionId : null]
  newTabIntent = { at: now, ids: ids.filter((id): id is string => Boolean(id)) }
}

/** True when this chat was asked for as a new tab; the ask is used up. A different chat opening leaves it for its own. */
export function takeNewTabIntent(sessionId: string, now: number = Date.now()): boolean {
  if (!newTabIntent || now - newTabIntent.at > NEW_TAB_INTENT_MS) {
    newTabIntent = null
    return false
  }
  if (!newTabIntent.ids.includes(sessionId)) {
    return false
  }
  newTabIntent = null
  return true
}
