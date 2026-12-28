/** Saved chat layouts (the Layout window): one small record per layout, kept in this browser for the signed-in person. */

export const CHAT_LAYOUT_MAX_SAVED = 50
export const CHAT_LAYOUT_NAME_MAX = 80
export const CHAT_LAYOUT_MAX_SCREENS = 6
export const CHAT_LAYOUT_MAX_TABS_PER_SCREEN = 24
const CHAT_LAYOUT_MAX_BYTES = 64_000

export type ChatLayoutTab = { worktreeId: string; sessionId: string; tabId: string }
export type ChatLayoutScreen = { tabs: ChatLayoutTab[]; activeIndex: number }
/** What a layout holds: the screens, each with its chat tabs. The same shape the renderer's LayoutSnapshot has. */
export type ChatLayoutSnapshot = { screens: ChatLayoutScreen[] }

export type SavedChatLayout = {
  id: string
  name: string
  snapshot: ChatLayoutSnapshot
  /** Counts up on every write; an update can name the one it was based on, so a save over a newer one (another tab) is refused. */
  rev: number
  createdAt: number
  updatedAt: number
}

/** A name the owner typed: trimmed, one line, 1 to 80 characters; null when it cannot be one. */
export function normalizeChatLayoutName(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const name = raw.replace(/\s+/g, ' ').trim()
  // eslint-disable-next-line no-control-regex -- control characters are exactly what a name must not hold
  if (!name || name.length > CHAT_LAYOUT_NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) {
    return null
  }
  return name
}

function nonEmpty(value: unknown, max = 512): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Strict check of a snapshot: only the known fields are kept, anything off is refused (null). */
export function normalizeChatLayoutSnapshot(raw: unknown): ChatLayoutSnapshot | null {
  if (!isRecord(raw) || !Array.isArray(raw.screens)) {
    return null
  }
  const screens: unknown[] = raw.screens
  if (screens.length < 1 || screens.length > CHAT_LAYOUT_MAX_SCREENS) {
    return null
  }
  const result: ChatLayoutScreen[] = []
  for (const screen of screens) {
    if (!isRecord(screen)) {
      return null
    }
    const { tabs, activeIndex } = screen
    if (!Array.isArray(tabs) || tabs.length > CHAT_LAYOUT_MAX_TABS_PER_SCREEN) {
      return null
    }
    const kept: ChatLayoutTab[] = []
    const tabList: unknown[] = tabs
    for (const t of tabList) {
      if (!isRecord(t) || !nonEmpty(t.worktreeId) || !nonEmpty(t.sessionId)) {
        return null
      }
      if (typeof t.tabId !== 'string' || t.tabId.length > 512) {
        return null
      }
      kept.push({ worktreeId: t.worktreeId, sessionId: t.sessionId, tabId: t.tabId })
    }
    if (typeof activeIndex !== 'number' || !Number.isInteger(activeIndex) || activeIndex < 0) {
      return null
    }
    result.push({
      tabs: kept,
      activeIndex: kept.length ? Math.min(activeIndex, kept.length - 1) : 0
    })
  }
  const snapshot = { screens: result }
  return JSON.stringify(snapshot).length > CHAT_LAYOUT_MAX_BYTES ? null : snapshot
}
