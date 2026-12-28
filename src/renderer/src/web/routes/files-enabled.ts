import { useSyncExternalStore } from 'react'
import { entryBindHeader } from '../direct-entry/local-entry-bind'

// Whether this host serves the Files page and the owner has switched it on. The menu lists the page only then. The host
// answers /orca-files/status for a signed-in browser when the page is on; anything else (switched off, not served, signed out)
// means "not listed". The page itself still opens by its address and says plainly why it is off.
const RECHECK_MS = 60_000
let on = false
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

export function filesPageOn(): boolean {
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
    const response = await fetch('/orca-files/status', {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', ...entryBindHeader() }
    })
    void response.body?.cancel().catch(() => {})
    set(response.ok)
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

/** True while the host serves the page and the owner has it switched on. */
export function useFilesPageOn(): boolean {
  return useSyncExternalStore(subscribe, filesPageOn, () => false)
}
