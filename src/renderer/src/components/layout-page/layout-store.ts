import { create } from 'zustand'
import {
  LAYOUT_LEGACY_STORAGE_KEY,
  LAYOUT_STORAGE_KEY,
  defaultLayout,
  parseLayout,
  serializeLayout,
  snapshotOf,
  stateFromSnapshot,
  type LayoutPaneRef,
  type LayoutSnapshot,
  type LayoutState
} from './layout-model'
import {
  activateTab,
  addEmptyTab,
  closeTab,
  dropTabs,
  fillTab,
  moveTab,
  openChatInNewTab,
  setCount,
  setFocused,
  showChat
} from './layout-ops'

/** Where the layout is kept: this browser only (per viewer). A blocked or empty store just means the default layout. */
export type LayoutStorage = Pick<Storage, 'getItem' | 'setItem'>

function browserStorage(): LayoutStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readSavedLayout(storage: LayoutStorage | null = browserStorage()): LayoutState {
  if (!storage) {
    return defaultLayout()
  }
  try {
    const raw = storage.getItem(LAYOUT_STORAGE_KEY)
    if (raw !== null) {
      return parseLayout(JSON.parse(raw))
    }
    // First time with tabs: the columns the owner had chosen carry over, one tab each.
    const legacy = storage.getItem(LAYOUT_LEGACY_STORAGE_KEY)
    return legacy === null ? defaultLayout() : parseLayout(JSON.parse(legacy))
  } catch {
    return defaultLayout()
  }
}

export function writeSavedLayout(
  state: LayoutState,
  storage: LayoutStorage | null = browserStorage()
): void {
  if (!storage) {
    return
  }
  try {
    storage.setItem(LAYOUT_STORAGE_KEY, serializeLayout(state))
  } catch {
    // The page works without saving; the layout is then kept only until the page closes.
  }
}

export type LayoutStore = LayoutState & {
  /** A chat pressed anywhere in the app: shown where it is a tab, else it replaces the tab in use on the screen last used. */
  showChat: (ref: LayoutPaneRef) => void
  /** "Open in new tab": adds a tab after the one in use (or shows the existing one). */
  openInNewTab: (ref: LayoutPaneRef) => void
  /** The picker of an empty tab (or a tab being changed) chose a chat. */
  fillTab: (screen: number, index: number, ref: LayoutPaneRef) => void
  addEmptyTab: (screen: number) => void
  closeTab: (screen: number, index: number) => void
  activateTab: (screen: number, index: number) => void
  moveTab: (fromScreen: number, fromIndex: number, toScreen: number, toIndex: number) => void
  /** Takes tabs out whose chat is gone for good; used by the Remove button of an unavailable tab and by clean-up. */
  dropTabs: (drop: (ref: LayoutPaneRef) => boolean) => void
  changeCount: (count: number) => void
  focusPane: (index: number) => void
  /** What is on screen, for the saved layouts of part B (empty tabs left out). */
  currentSnapshot: () => LayoutSnapshot
  /** Shows exactly this snapshot. */
  applySnapshot: (snapshot: LayoutSnapshot) => void
}

/** A store of its own, not part of the app store: the layout is a per-browser view setting, never sent anywhere. */
export function createLayoutStore(storage: LayoutStorage | null = browserStorage()) {
  const store = create<LayoutStore>((set, get) => {
    const apply = (next: LayoutState): void => {
      const current = get()
      if (
        next === current ||
        (next.screens === current.screens &&
          next.count === current.count &&
          next.focusedIndex === current.focusedIndex)
      ) {
        return
      }
      set({ count: next.count, screens: next.screens, focusedIndex: next.focusedIndex })
      writeSavedLayout(next, storage)
    }
    return {
      ...readSavedLayout(storage),
      showChat: (ref) => apply(showChat(get(), ref)),
      openInNewTab: (ref) => apply(openChatInNewTab(get(), ref)),
      fillTab: (screen, index, ref) => apply(fillTab(get(), screen, index, ref)),
      addEmptyTab: (screen) => apply(addEmptyTab(get(), screen)),
      closeTab: (screen, index) => apply(closeTab(get(), screen, index)),
      activateTab: (screen, index) => apply(activateTab(get(), screen, index)),
      moveTab: (a, b, c, d) => apply(moveTab(get(), a, b, c, d)),
      dropTabs: (drop) => apply(dropTabs(get(), drop)),
      changeCount: (count) => apply(setCount(get(), count)),
      focusPane: (index) => apply(setFocused(get(), index)),
      currentSnapshot: () => snapshotOf(get()),
      applySnapshot: (snapshot) => apply(stateFromSnapshot(snapshot, get().focusedIndex))
    }
  })
  return store
}

export const useLayoutStore = createLayoutStore()

/** What is on screen now, for the saved layouts: one entry per screen shown. */
export function currentSnapshot(): LayoutSnapshot {
  return useLayoutStore.getState().currentSnapshot()
}

/** Shows exactly this snapshot (its screens set the screen count). */
export function applySnapshot(snapshot: LayoutSnapshot): void {
  useLayoutStore.getState().applySnapshot(snapshot)
}
