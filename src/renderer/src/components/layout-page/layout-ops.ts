import {
  clampActive,
  clampCount,
  fitToCount,
  type LayoutPaneRef,
  type LayoutState,
  type LiveScreen
} from './layout-model'

type ChatKey = Pick<LayoutPaneRef, 'worktreeId' | 'sessionId'>

/** Where a chat is in the layout (screen and tab), or null. */
export function findTab(
  state: LayoutState,
  ref: ChatKey
): { screen: number; index: number } | null {
  for (let screen = 0; screen < state.count; screen += 1) {
    const index = state.screens[screen].tabs.findIndex(
      (tab) => tab !== null && tab.worktreeId === ref.worktreeId && tab.sessionId === ref.sessionId
    )
    if (index !== -1) {
      return { screen, index }
    }
  }
  return null
}

function withScreen(state: LayoutState, screen: number, next: LiveScreen): LayoutState {
  const screens = state.screens.slice()
  screens[screen] = next
  return { ...state, screens }
}

function cleanScreen(screen: LiveScreen): LiveScreen {
  return { tabs: screen.tabs, activeIndex: clampActive(screen.activeIndex, screen.tabs.length) }
}

export function setCount(state: LayoutState, count: number): LayoutState {
  const next = clampCount(count)
  return next === state.count ? state : fitToCount({ ...state, count: next })
}

export function setFocused(state: LayoutState, index: number): LayoutState {
  const next = Math.min(state.count - 1, Math.max(0, index))
  return next === state.focusedIndex ? state : { ...state, focusedIndex: next }
}

/** The tab shown on a screen, or null (an empty screen, or an empty tab). */
export function activeTabOf(state: LayoutState, screen: number): LayoutPaneRef | null {
  return state.screens[screen]?.tabs[state.screens[screen].activeIndex] ?? null
}

/** Press a tab: it shows, and its screen is the one last used. */
export function activateTab(state: LayoutState, screen: number, index: number): LayoutState {
  const current = state.screens[screen]
  if (!current || index < 0 || index >= current.tabs.length) {
    return state
  }
  if (current.activeIndex === index && state.focusedIndex === screen) {
    return state
  }
  return setFocused(withScreen(state, screen, { ...current, activeIndex: index }), screen)
}

/** The plus button: an empty tab at the end of the screen's row, shown at once. One empty tab per screen is enough. */
export function addEmptyTab(state: LayoutState, screen: number): LayoutState {
  const current = state.screens[screen]
  if (!current || screen >= state.count) {
    return state
  }
  const existing = current.tabs.indexOf(null)
  if (existing !== -1) {
    return activateTab(state, screen, existing)
  }
  const tabs = [...current.tabs, null]
  return setFocused(withScreen(state, screen, { tabs, activeIndex: tabs.length - 1 }), screen)
}

/** Closing a tab only takes it out of the layout (the chat is never touched); a neighbour is shown instead. */
export function closeTab(state: LayoutState, screen: number, index: number): LayoutState {
  const current = state.screens[screen]
  if (!current || index < 0 || index >= current.tabs.length) {
    return state
  }
  const tabs = current.tabs.filter((_, at) => at !== index)
  const activeIndex =
    index < current.activeIndex
      ? current.activeIndex - 1
      : index === current.activeIndex
        ? Math.min(index, tabs.length - 1)
        : current.activeIndex
  return withScreen(state, screen, cleanScreen({ tabs, activeIndex }))
}

/** Reorder inside a screen, or move a tab to another screen (`toIndex` is where it lands in that row). The moved tab shows. */
export function moveTab(
  state: LayoutState,
  fromScreen: number,
  fromIndex: number,
  toScreen: number,
  toIndex: number
): LayoutState {
  const source = state.screens[fromScreen]
  const target = state.screens[toScreen]
  if (
    !source ||
    !target ||
    toScreen >= state.count ||
    fromIndex < 0 ||
    fromIndex >= source.tabs.length
  ) {
    return state
  }
  const moved = source.tabs[fromIndex]
  if (fromScreen === toScreen) {
    const at = Math.min(Math.max(0, toIndex), source.tabs.length - 1)
    if (at === fromIndex) {
      return state
    }
    const tabs = source.tabs.filter((_, i) => i !== fromIndex)
    tabs.splice(at, 0, moved)
    return setFocused(withScreen(state, fromScreen, { tabs, activeIndex: at }), fromScreen)
  }
  const sourceTabs = source.tabs.filter((_, i) => i !== fromIndex)
  const sourceActive = fromIndex < source.activeIndex ? source.activeIndex - 1 : source.activeIndex
  const targetTabs = target.tabs.slice()
  const at = Math.min(Math.max(0, toIndex), targetTabs.length)
  targetTabs.splice(at, 0, moved)
  const screens = state.screens.slice()
  screens[fromScreen] = cleanScreen({ tabs: sourceTabs, activeIndex: sourceActive })
  screens[toScreen] = { tabs: targetTabs, activeIndex: at }
  return setFocused({ ...state, screens }, toScreen)
}

/** Fills an empty tab (or any tab) of a screen with a chat. A chat already a tab elsewhere is shown there instead. */
export function fillTab(
  state: LayoutState,
  screen: number,
  index: number,
  ref: LayoutPaneRef
): LayoutState {
  const found = findTab(state, ref)
  if (found) {
    return activateTab(state, found.screen, found.index)
  }
  const current = state.screens[screen]
  if (!current || index < 0 || index >= current.tabs.length) {
    return state
  }
  const tabs = current.tabs.slice()
  tabs[index] = ref
  return setFocused(withScreen(state, screen, { tabs, activeIndex: index }), screen)
}

/**
 * A chat was opened from anywhere in the app (sidebar, search, links...). Already a tab: that tab shows, nothing is
 * replaced. Otherwise it takes the place of the tab in use on the screen last used (an empty tab included); that
 * screen having no tab yet, it becomes its first.
 */
export function showChat(state: LayoutState, ref: LayoutPaneRef): LayoutState {
  const found = findTab(state, ref)
  if (found) {
    return activateTab(state, found.screen, found.index)
  }
  const screen = Math.min(state.count - 1, Math.max(0, state.focusedIndex))
  const current = state.screens[screen]
  if (current.tabs.length === 0) {
    return withScreen(state, screen, { tabs: [ref], activeIndex: 0 })
  }
  return fillTab(state, screen, current.activeIndex, ref)
}

/** "Open in new tab": the chat gets a tab after the one in use on the screen last used. Already a tab: that one shows. */
export function openChatInNewTab(state: LayoutState, ref: LayoutPaneRef): LayoutState {
  const found = findTab(state, ref)
  if (found) {
    return activateTab(state, found.screen, found.index)
  }
  const screen = Math.min(state.count - 1, Math.max(0, state.focusedIndex))
  const current = state.screens[screen]
  const at = current.tabs.length === 0 ? 0 : current.activeIndex + 1
  const tabs = current.tabs.slice()
  tabs.splice(at, 0, ref)
  return withScreen(state, screen, { tabs, activeIndex: at })
}

/** Takes out the tabs whose chat is not in `keep` (a chat that is gone for good); empty tabs stay. */
export function dropTabs(state: LayoutState, drop: (ref: LayoutPaneRef) => boolean): LayoutState {
  let next = state
  for (let screen = 0; screen < state.count; screen += 1) {
    for (let index = next.screens[screen].tabs.length - 1; index >= 0; index -= 1) {
      const tab = next.screens[screen].tabs[index]
      if (tab && drop(tab)) {
        next = closeTab(next, screen, index)
      }
    }
  }
  return next
}

/** What a phone shows: every screen's tabs in one row, in screen order. Only a view; nothing is merged or saved. */
export function phoneRow(
  state: LayoutState
): { screen: number; index: number; tab: LayoutPaneRef | null }[] {
  const row: { screen: number; index: number; tab: LayoutPaneRef | null }[] = []
  for (let screen = 0; screen < state.count; screen += 1) {
    state.screens[screen].tabs.forEach((tab, index) => row.push({ screen, index, tab }))
  }
  return row
}
