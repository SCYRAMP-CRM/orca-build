// The choice "Show the call" (item 358), and which of the chat's own messages a spoken request became.
import { create } from 'zustand'
import type { VoiceJoin } from './chat-voice-in-chat-lines'

export type ShowCall = 'separate' | 'chat'

const SHOW_CALL = 'orca:chat-voice:show-call'

/**
 * Whether a device may choose the separate panel. Off: a call is always shown in the chat, whatever a device chose before.
 * Turn it on to bring the choice (and the setting that offers it) back.
 */
export const OFFER_SEPARATE = false

/** What a call shows as: the choice this device made if the choice is offered; where none was made, the chat. */
export function resolveShowCall(stored: string | null, offered: boolean): ShowCall {
  return offered && stored === 'separate' ? 'separate' : 'chat'
}

function loadShowCall(): ShowCall {
  try {
    return resolveShowCall(window.localStorage.getItem(SHOW_CALL), OFFER_SEPARATE)
  } catch {
    return 'chat'
  }
}

type ShowCallState = {
  /** `chat` (the default): the call inside the chat it is on. `separate`: the call's own panel. A choice is remembered on this device. */
  mode: ShowCall
  setMode(mode: ShowCall): void
}

export const useShowCallStore = create<ShowCallState>((set) => ({
  mode: loadShowCall(),
  setMode: (mode) => {
    try {
      window.localStorage.setItem(SHOW_CALL, mode)
    } catch {
      // Blocked storage: the choice lasts until the page is closed.
    }
    set({ mode: resolveShowCall(mode, OFFER_SEPARATE) })
  }
}))

type JoinState = {
  /** What each message list that draws the call (a chat can be open twice, as in two layout tabs) says its messages became. */
  byList: ReadonlyMap<string, ReadonlyMap<string, VoiceJoin>>
  set(list: string, entries: ReadonlyMap<string, VoiceJoin>): void
  drop(list: string): void
}

export const useVoiceJoinStore = create<JoinState>((set) => ({
  byList: new Map(),
  set: (list, entries) => set((state) => ({ byList: new Map(state.byList).set(list, entries) })),
  drop: (list) =>
    set((state) => {
      const byList = new Map(state.byList)
      byList.delete(list)
      return { byList }
    })
}))

/** What the spoken request that became this message was, from whichever list draws it. */
export function useVoiceJoin(messageId: string): VoiceJoin | undefined {
  return useVoiceJoinStore((state) => {
    for (const entries of state.byList.values()) {
      const found = entries.get(messageId)
      if (found) {
        return found
      }
    }
    return undefined
  })
}

type BarsState = {
  /** The chats whose message box carries the call bar right now: the call's own chat, on screen. */
  shown: ReadonlySet<string>
  show(chatKey: string): void
  hide(chatKey: string): void
}

export const useCallBarsStore = create<BarsState>((set) => ({
  shown: new Set(),
  show: (chatKey) => set((state) => ({ shown: new Set([...state.shown, chatKey]) })),
  hide: (chatKey) =>
    set((state) => {
      const shown = new Set(state.shown)
      shown.delete(chatKey)
      return { shown }
    })
}))
