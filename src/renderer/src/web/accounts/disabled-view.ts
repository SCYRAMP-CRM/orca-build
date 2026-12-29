import { useSyncExternalStore } from 'react'

// each with its name, when it was disabled and ONE button: Enable. The switch is OFF to start with and is kept on THIS device only (this browser), one for each place: the Email list, the Accounts list, and a codebase's window (its links,

export type DisabledSurface = 'email' | 'accounts' | 'codebase'

const KEYS: Record<DisabledSurface, string> = {
  email: 'orca-accounts-show-disabled-email',
  accounts: 'orca-accounts-show-disabled-accounts',
  codebase: 'orca-accounts-show-disabled-codebase'
}

/** Only "1" is on. */
export const parseShowDisabled = (raw: string | null | undefined): boolean => raw === '1'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const state: Record<DisabledSurface, boolean> = {
  email: parseShowDisabled(read(KEYS.email)),
  accounts: parseShowDisabled(read(KEYS.accounts)),
  codebase: parseShowDisabled(read(KEYS.codebase))
}
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** true = the disabled rows of this place are listed (apart from the live ones, each with its Enable button). */
export const useShowDisabled = (surface: DisabledSurface): boolean =>
  useSyncExternalStore(
    subscribe,
    () => state[surface],
    () => false
  )

export function setShowDisabled(surface: DisabledSurface, next: boolean) {
  if (state[surface] === next) return
  state[surface] = next
  try {
    if (next) localStorage.setItem(KEYS[surface], '1')
    else localStorage.removeItem(KEYS[surface])
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}
