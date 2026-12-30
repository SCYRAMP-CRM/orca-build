import { useSyncExternalStore } from 'react'
import { translate } from '@/i18n/i18n'

const KEY = 'orca-accounts-codebase-list'

export type CodebaseListMode = 'cards' | 'table'
export const CODEBASE_LIST_MODES: readonly { value: CodebaseListMode; label: string }[] = [
  {
    value: 'cards',
    get label() {
      return translate('auto.web.accounts.codebase.list.mode.955c89084c', 'Cards')
    }
  },
  {
    value: 'table',
    get label() {
      return translate('auto.web.accounts.codebase.list.mode.291ff247af', 'Table')
    }
  }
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
