// Up to when the owner deleted each chat's saved call lines, as this page knows it (item 358). The server holds the real time; this is
// what the page was told at once by its own delete, so that the lines it had already loaded go without a reload.
import { create } from 'zustand'

type ClearedState = {
  /** Chat key (host:sessionId) -> seconds; lines at or before it are not shown. */
  at: Record<string, number>
  mark(key: string, at: number): void
  /** Chats the server was seen to hold saved lines for (read on this page), whichever device made the call: the delete reaches them too. */
  held: Record<string, true>
  hold(key: string): void
  release(key: string): void
}

export const useClearedLinesStore = create<ClearedState>((set) => ({
  at: {},
  mark: (key, at) =>
    set((state) => (at > (state.at[key] ?? 0) ? { at: { ...state.at, [key]: at } } : state)),
  held: {},
  hold: (key) =>
    set((state) => (state.held[key] ? state : { held: { ...state.held, [key]: true } })),
  release: (key) =>
    set((state) => {
      if (!state.held[key]) {
        return state
      }
      const { [key]: _gone, ...rest } = state.held
      return { held: rest }
    })
}))
