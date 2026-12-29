import { useSyncExternalStore } from 'react'

// Kept on this device only (this browser).

const KEY = 'orca-accounts-env-show-values'

/** Only "1" is on: a new device, junk and no storage are all off (the safe way). */
export const parseShowValues = (raw: string | null | undefined): boolean => raw === '1'

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let on = parseShowValues(read())
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useShowEnvValues = () =>
  useSyncExternalStore(
    subscribe,
    () => on,
    () => false
  )

export function setShowEnvValues(next: boolean) {
  if (on === next) return
  on = next
  try {
    if (next) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}
