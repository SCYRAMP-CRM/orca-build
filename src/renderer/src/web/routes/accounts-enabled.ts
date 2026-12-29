import { useSyncExternalStore } from 'react'
import { entryBindHeader } from '../direct-entry/local-entry-bind'

// Whether this host serves the Accounts page to this browser: the host answers /orca-accounts/status with the person's role.
// The menu lists the page only for the owner; anything else (not served, signed out, a gifted person) means "not listed".
const RECHECK_MS = 60_000
let on = false
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

export function accountsPageOn(): boolean {
  return on
}

function set(next: boolean): void {
  if (next !== on) {
    on = next
    listeners.forEach((listener) => listener())
  }
}

async function probe(): Promise<void> {
  try {
    const response = await fetch('/orca-accounts/status', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', ...entryBindHeader() }
    })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      set(false)
      return
    }
    const body = (await response.json().catch(() => null)) as { role?: unknown } | null
    set(body?.role === 'owner')
  } catch {
    // The host is briefly unreachable: keep what the menu shows.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    void probe()
    timer = setInterval(() => void probe(), RECHECK_MS)
    document.addEventListener('visibilitychange', onVisible)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      if (timer) {
        clearInterval(timer)
        timer = null
      }
      document.removeEventListener('visibilitychange', onVisible)
    }
  }
}

function onVisible(): void {
  if (document.visibilityState === 'visible') {
    void probe()
  }
}

/** True while the host serves the page and this browser is the owner's. */
export function useAccountsPageOn(): boolean {
  return useSyncExternalStore(subscribe, accountsPageOn, () => false)
}
