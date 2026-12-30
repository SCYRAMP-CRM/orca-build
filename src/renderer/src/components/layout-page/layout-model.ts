/** The Layout button shows 1 to 6 screens side by side; each screen is a row of chat tabs with the chat of the open tab below. */
export const LAYOUT_MIN_PANES = 1
export const LAYOUT_MAX_PANES = 6
export const LAYOUT_DEFAULT_PANES = 1
/** Where the screens on this device are kept. The older key holds the columns of the first Layout button. */
export const LAYOUT_STORAGE_KEY = 'orca:layout-screens:v1'
export const LAYOUT_LEGACY_STORAGE_KEY = 'orca:layout-columns:v1'

/** A tab only POINTS at an existing chat: the workspace it lives in and its session. It never owns or creates one. */
export type LayoutPaneRef = {
  worktreeId: string
  sessionId: string
  /** The tab id the chat had when it was picked; the session id is what identifies the chat. */
  tabId: string
}

/** One screen as it is saved and handed between parts: its chats in tab order, and which one is open. */
export type LayoutScreen = { tabs: LayoutPaneRef[]; activeIndex: number }
/** Everything on screen: one entry per screen shown (1 to 6). A chat is in one place only. */
export type LayoutSnapshot = { screens: LayoutScreen[] }

/** A tab of the live layout: a chat, or an empty tab (the plus button) that the next chat pressed fills. */
export type LayoutTab = LayoutPaneRef | null
export type LiveScreen = { tabs: LayoutTab[]; activeIndex: number }

export type LayoutState = {
  /** How many screens are shown (1 to 6). */
  count: number
  /** Always LAYOUT_MAX_PANES long; only the first `count` are shown, the rest are empty. */
  screens: LiveScreen[]
  /** The screen last used: the one a pressed chat opens in. */
  focusedIndex: number
}

export function emptyScreen(): LiveScreen {
  return { tabs: [], activeIndex: 0 }
}

export function emptyScreens(): LiveScreen[] {
  return Array.from({ length: LAYOUT_MAX_PANES }, () => emptyScreen())
}

export function defaultLayout(): LayoutState {
  return { count: LAYOUT_DEFAULT_PANES, screens: emptyScreens(), focusedIndex: 0 }
}

export function clampCount(value: unknown): number {
  const n =
    typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : LAYOUT_DEFAULT_PANES
  return Math.min(LAYOUT_MAX_PANES, Math.max(LAYOUT_MIN_PANES, n))
}

function parseRef(value: unknown): LayoutPaneRef | null {
  if (!value || typeof value !== 'object') {
    return null
  }
  const { worktreeId, sessionId, tabId } = value as Record<string, unknown>
  if (
    typeof worktreeId !== 'string' ||
    !worktreeId ||
    typeof sessionId !== 'string' ||
    !sessionId ||
    typeof tabId !== 'string'
  ) {
    return null
  }
  return { worktreeId, sessionId, tabId }
}

export function paneKey(ref: Pick<LayoutPaneRef, 'worktreeId' | 'sessionId'>): string {
  return `${ref.worktreeId}\u0000${ref.sessionId}`
}

export function clampActive(index: unknown, length: number): number {
  const n = typeof index === 'number' && Number.isFinite(index) ? Math.floor(index) : 0
  return Math.min(Math.max(0, length - 1), Math.max(0, n))
}

/** Tolerant: anything unreadable gives one empty screen; a bad tab is dropped, a chat repeated in a second place keeps its first. */
export function parseSnapshot(raw: unknown): LayoutSnapshot {
  const stored =
    raw && typeof raw === 'object' && Array.isArray((raw as Record<string, unknown>).screens)
      ? ((raw as Record<string, unknown>).screens as unknown[])
      : []
  const seen = new Set<string>()
  const screens: LayoutScreen[] = []
  for (const entry of stored.slice(0, LAYOUT_MAX_PANES)) {
    const value = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
    const tabs: LayoutPaneRef[] = []
    for (const item of Array.isArray(value.tabs) ? value.tabs : []) {
      const ref = parseRef(item)
      if (ref && !seen.has(paneKey(ref))) {
        seen.add(paneKey(ref))
        tabs.push(ref)
      }
    }
    screens.push({ tabs, activeIndex: clampActive(value.activeIndex, tabs.length) })
  }
  return { screens: screens.length > 0 ? screens : [{ tabs: [], activeIndex: 0 }] }
}

export function sameSnapshot(a: LayoutSnapshot, b: LayoutSnapshot): boolean {
  if (a.screens.length !== b.screens.length) {
    return false
  }
  return a.screens.every((screen, index) => {
    const other = b.screens[index]
    return (
      screen.activeIndex === other.activeIndex &&
      screen.tabs.length === other.tabs.length &&
      screen.tabs.every((tab, at) => paneKey(tab) === paneKey(other.tabs[at]))
    )
  })
}

/** What the state shows now, as a snapshot: empty tabs are left out, and the open tab stays the same chat. */
export function snapshotOf(state: Pick<LayoutState, 'screens' | 'count'>): LayoutSnapshot {
  return {
    screens: state.screens.slice(0, state.count).map((screen) => {
      const tabs: LayoutPaneRef[] = []
      let activeIndex = 0
      screen.tabs.forEach((tab, index) => {
        if (tab) {
          if (index <= screen.activeIndex) {
            activeIndex = tabs.length
          }
          tabs.push(tab)
        }
      })
      return { tabs, activeIndex: clampActive(activeIndex, tabs.length) }
    })
  }
}

/** The state that shows exactly this snapshot (the screens past it are empty). */
export function stateFromSnapshot(snapshot: LayoutSnapshot, focusedIndex = 0): LayoutState {
  const parsed = parseSnapshot(snapshot)
  const screens = emptyScreens()
  parsed.screens.forEach((screen, index) => {
    screens[index] = { tabs: screen.tabs.slice(), activeIndex: screen.activeIndex }
  })
  const count = parsed.screens.length
  return {
    count,
    screens,
    focusedIndex: Math.min(count - 1, Math.max(0, Math.floor(focusedIndex) || 0))
  }
}

/** The older Layout button's columns: column 1 was the open chat view itself (it had no saved chat), the others one chat each. */
function parseLegacyColumns(raw: unknown): LayoutState {
  if (!raw || typeof raw !== 'object') {
    return defaultLayout()
  }
  const value = raw as Record<string, unknown>
  const count = clampCount(value.count)
  const panes = Array.isArray(value.panes) ? value.panes : []
  const screens = emptyScreens()
  const seen = new Set<string>()
  for (let index = 1; index < count; index += 1) {
    const ref = parseRef(panes[index])
    if (ref && !seen.has(paneKey(ref))) {
      seen.add(paneKey(ref))
      screens[index] = { tabs: [ref], activeIndex: 0 }
    }
  }
  return { count, screens, focusedIndex: 0 }
}

/** Reads a saved state: the screens format, or the older columns. Unreadable gives the default. */
export function parseLayout(raw: unknown): LayoutState {
  if (!raw || typeof raw !== 'object') {
    return defaultLayout()
  }
  const value = raw as Record<string, unknown>
  if (!Array.isArray(value.screens)) {
    return parseLegacyColumns(raw)
  }
  const seen = new Set<string>()
  const screens = emptyScreens()
  const stored = value.screens.slice(0, LAYOUT_MAX_PANES)
  stored.forEach((entry, index) => {
    const item = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : {}
    const tabs: LayoutTab[] = []
    for (const part of Array.isArray(item.tabs) ? item.tabs : []) {
      if (part === null) {
        tabs.push(null)
        continue
      }
      const ref = parseRef(part)
      if (ref && !seen.has(paneKey(ref))) {
        seen.add(paneKey(ref))
        tabs.push(ref)
      }
    }
    screens[index] = { tabs, activeIndex: clampActive(item.activeIndex, tabs.length) }
  })
  const count = clampCount(value.count ?? stored.length)
  const focused = typeof value.focusedIndex === 'number' ? Math.floor(value.focusedIndex) : 0
  return fitToCount({ count, screens, focusedIndex: focused })
}

export function serializeLayout(state: LayoutState): string {
  return JSON.stringify({
    count: state.count,
    screens: state.screens.slice(0, state.count),
    focusedIndex: state.focusedIndex
  })
}

/** Screens past the count are never kept hidden: their tabs join the last screen shown, so nothing on screen is lost or unreachable. */
export function fitToCount(state: LayoutState): LayoutState {
  const count = clampCount(state.count)
  const screens = state.screens.slice()
  while (screens.length < LAYOUT_MAX_PANES) {
    screens.push(emptyScreen())
  }
  const last = screens[count - 1]
  const extra: LayoutTab[] = []
  for (let index = count; index < LAYOUT_MAX_PANES; index += 1) {
    extra.push(...screens[index].tabs.filter((tab) => tab !== null))
    screens[index] = emptyScreen()
  }
  if (extra.length > 0) {
    screens[count - 1] = { tabs: [...last.tabs, ...extra], activeIndex: last.activeIndex }
  }
  return {
    count,
    screens,
    focusedIndex: Math.min(count - 1, Math.max(0, Math.floor(state.focusedIndex) || 0))
  }
}
