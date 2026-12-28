import type { LayoutPaneRef, LayoutState } from './layout-model'
import { activeTabOf, findTab } from './layout-ops'

/** What the ordinary chat view (the app's own open chat) is showing: a chat, some other tab (a terminal...), or nothing is open. */
export type OpenSurface =
  | { kind: 'chat'; chat: LayoutPaneRef }
  | { kind: 'other' }
  | { kind: 'none' }

export type OrdinaryPlacement = {
  /** The screen the ordinary view is drawn in. */
  screen: number
  /** False: the open chat is not the tab in use anywhere, so the view is kept (hidden) and nothing is drawn twice. */
  visible: boolean
}

/**
 * Where the ordinary chat view is drawn. The app has one open chat; the screen whose tab in use is that chat shows the
 * ordinary view, so a chat is drawn exactly once. Other screens draw their chats themselves. One screen (phone): the
 * ordinary view is always the screen.
 */
export function ordinaryPlacement(
  state: LayoutState,
  open: OpenSurface,
  oneScreen: boolean
): OrdinaryPlacement {
  const focused = Math.min(state.count - 1, Math.max(0, state.focusedIndex))
  if (oneScreen) {
    // The screen shows its empty tab's picker instead of the app view while that tab is the one in use.
    const screen = state.screens[focused]
    return { screen: focused, visible: screen.tabs[screen.activeIndex] !== null }
  }
  if (open.kind !== 'chat') {
    // A terminal or no chat at all: the app view, unless the plus left an empty tab in use (its picker is drawn).
    const screen = state.screens[focused]
    return { screen: focused, visible: screen.tabs[screen.activeIndex] !== null }
  }
  const found = findTab(state, open.chat)
  if (!found) {
    return { screen: focused, visible: false }
  }
  const showing = activeTabOf(state, found.screen)
  const visible = showing !== null && showing.sessionId === open.chat.sessionId
  return { screen: found.screen, visible }
}

/** The tab to show: the one in use on the screen last used, when it is a chat. */
function focusedChat(state: LayoutState): LayoutPaneRef | null {
  const focused = Math.min(state.count - 1, Math.max(0, state.focusedIndex))
  return activeTabOf(state, focused)
}

/**
 * The chat the app has to open so that its own view and the layout agree, or null when they already do. A press on a
 * tab, a closed tab, a moved tab or a layout applied from the saved ones change only the layout; this brings the app
 * along. A terminal or other tab the owner opened by hand is never taken away.
 */
export function chatToShowInApp(
  state: LayoutState,
  open: OpenSurface,
  oneScreen: boolean
): LayoutPaneRef | null {
  if (open.kind === 'other') {
    return null
  }
  const wanted = focusedChat(state)
  if (!wanted) {
    return null
  }
  if (open.kind === 'none') {
    return wanted
  }
  if (oneScreen) {
    return wanted.sessionId === open.chat.sessionId && wanted.worktreeId === open.chat.worktreeId
      ? null
      : wanted
  }
  return ordinaryPlacement(state, open, false).visible ? null : wanted
}
