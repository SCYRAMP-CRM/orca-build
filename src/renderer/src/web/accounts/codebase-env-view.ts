import { useSyncExternalStore } from 'react'

// holds: the OLD view (every environment stacked on the page) is the device setting "Show every environment on the Env tab at once" (Settings > Pages), off by default.

const KEY = 'orca-accounts-env-all-sets'
const CHOSEN_PREFIX = 'orca-accounts-env-chosen:'

/** Only "1" is the old stacked view: a new device, junk and no storage all get the select (the new way). */
export const parseAllSets = (raw: string | null | undefined): boolean => raw === '1'

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

let all = parseAllSets(read(KEY))
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** true = the old view: every environment stacked on the Env tab, no select. */
export const useShowAllEnvSets = () =>
  useSyncExternalStore(
    subscribe,
    () => all,
    () => false
  )

export function setShowAllEnvSets(next: boolean) {
  if (all === next) return
  all = next
  try {
    if (next) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}

const NAME_MAX = 80

/** The environment this device looked at last in one codebase, or null (nothing kept, junk, too long, no storage). */
export function readChosenEnv(codebaseId: string): string | null {
  const raw = read(`${CHOSEN_PREFIX}${codebaseId}`)
  return typeof raw === 'string' && raw.trim() !== '' && raw.length <= NAME_MAX ? raw : null
}

export function rememberChosenEnv(codebaseId: string, name: string) {
  if (name.trim() === '' || name.length > NAME_MAX) return
  try {
    localStorage.setItem(`${CHOSEN_PREFIX}${codebaseId}`, name)
  } catch {
    // No storage: the choice holds only while the tab is open.
  }
}

/**
 * (renamed, disabled) is never chosen: the next one in the list is. null only when there is no environment at all.
 */
export function pickEnvironment(
  names: readonly string[],
  picked: string | null,
  remembered: string | null
): string | null {
  if (picked !== null && names.includes(picked)) return picked
  if (remembered !== null && names.includes(remembered)) return remembered
  return names[0] ?? null
}
