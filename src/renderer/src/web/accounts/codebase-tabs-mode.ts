import { useSyncExternalStore } from 'react'

// "Show all five codebase tabs" in Settings (off by default). Only what is shown changes: the data of Deployment and Environment variables stays where it is.
// Kept on this device only (this browser).

const KEY = 'orca-accounts-codebase-tabs-five'

/** Only "1" is on: a new device, junk and no storage are all three tabs. */
export const parseFive = (raw: string | null | undefined): boolean => raw === '1'

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let five = parseFive(read())
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useFiveCodebaseTabs = () =>
  useSyncExternalStore(
    subscribe,
    () => five,
    () => false
  )

export function setFiveCodebaseTabs(on: boolean) {
  if (five === on) return
  five = on
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}
