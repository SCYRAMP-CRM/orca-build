import { useSyncExternalStore } from 'react'
import {
  WAY_KEY,
  parseWay,
  type CodebaseWindowWay
} from '../../../../shared/accounts-tabs/codebase-window'

// the new way is the key's absence, so a new device, junk and no storage are all the new way. A window that is already open keeps the way it opened with (CodebaseModal.tsx): a change takes effect on the next one.

function read(): string | null {
  try {
    return localStorage.getItem(WAY_KEY)
  } catch {
    return null
  }
}

let way: CodebaseWindowWay = parseWay(read())
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const PANE_SELECTOR = '[data-overlay-panel]'
/** Did a press or a key come from inside the pane? (The target of the event.) */
export const inPane = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest(PANE_SELECTOR) !== null

export const useCodebaseWindowWay = (): CodebaseWindowWay =>
  useSyncExternalStore(
    subscribe,
    () => way,
    () => 'beside'
  )
export const codebaseWindowWayNow = (): CodebaseWindowWay => way

export function setCodebaseWindowWay(next: CodebaseWindowWay) {
  if (way === next) return
  way = next
  try {
    if (next === 'over') localStorage.setItem(WAY_KEY, 'over')
    else localStorage.removeItem(WAY_KEY)
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}
