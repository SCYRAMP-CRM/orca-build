import { useSyncExternalStore } from 'react'

/** The project names (by projectNameKey) that this computer's list draws a project group for. The list
 *  publishes them; the "Other computers" block reads them, so a chat is in exactly one of the two. */
let keys: ReadonlySet<string> = new Set()
const listeners = new Set<() => void>()

const same = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  a.size === b.size && [...a].every((key) => b.has(key))

export function publishLocalProjectKeys(next: ReadonlySet<string>): void {
  if (same(keys, next)) {
    return
  }
  keys = next
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useLocalProjectKeys(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () => keys)
}
