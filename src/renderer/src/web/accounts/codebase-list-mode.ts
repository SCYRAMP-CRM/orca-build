import { useSyncExternalStore } from 'react'


const KEY = 'orca-accounts-codebase-list'

export type CodebaseListMode = 'cards' | 'table'
export const CODEBASE_LIST_MODES: readonly { value: CodebaseListMode; label: string }[] = [
  { value: 'cards', label: 'Cards' },
  { value: 'table', label: 'Table' }
]

/** Only "table" is the earlier table: a new device, junk and no storage are cards. */
export const parseListMode = (raw: string | null | undefined): CodebaseListMode =>
  raw === 'table' ? 'table' : 'cards'

function read(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

let mode = parseListMode(read())
const listeners = new Set<() => void>()
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useCodebaseListMode = (): CodebaseListMode =>
  useSyncExternalStore(
    subscribe,
    () => mode,
    () => 'cards'
  )

export function setCodebaseListMode(next: CodebaseListMode) {
  if (mode === next) return
  mode = next
  try {
    if (next === 'table') localStorage.setItem(KEY, 'table')
    else localStorage.removeItem(KEY)
  } catch {
    // No storage (a private window): the choice holds until the page is reloaded.
  }
  listeners.forEach((l) => l())
}
