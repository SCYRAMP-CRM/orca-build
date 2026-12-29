import { useSyncExternalStore } from 'react'
import { callKnowledge } from '@/components/knowledge/knowledge-client'
import { KnowledgeError } from '@/components/knowledge/knowledge-types'

// The server decides who may see the tree. It is asked once per page and again when the page comes back into view; a
// server without the engine, or a person without access, answers with an error and the button stays away.
const AGAIN_MS = 60_000
// The first answer can fail only because the page is not connected to the server yet, or because the engine is still
// starting. Asking again after a few seconds finds it; without this the button stayed away for a minute.
const RETRY_MS = [1500, 4000, 10_000, 25_000]
// These answers are final for this person: the server said no, so nothing is asked again soon.
const FINAL: ReadonlySet<string> = new Set(['forbidden', 'not_found', 'bad_request'])
let on = false
let askedAt = -Infinity
let retries = 0
let retryTimer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()

async function ask(): Promise<void> {
  if (performance.now() - askedAt < AGAIN_MS || document.visibilityState !== 'visible') {
    return
  }
  askedAt = performance.now()
  let failure: unknown = null
  const next = await callKnowledge('health', {}).then(
    () => true,
    (error: unknown) => {
      failure = error
      return false
    }
  )
  if (next) {
    retries = 0
  } else if (
    retries < RETRY_MS.length &&
    !(failure instanceof KnowledgeError && FINAL.has(failure.code))
  ) {
    retryTimer = setTimeout(() => {
      retryTimer = null
      askedAt = -Infinity
      void ask()
    }, RETRY_MS[retries])
    retries += 1
  }
  if (next !== on) {
    on = next
    listeners.forEach((listener) => listener())
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1) {
    void ask()
    document.addEventListener('visibilitychange', ask)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      document.removeEventListener('visibilitychange', ask)
      if (retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
    }
  }
}

export function useKnowledgeOn(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => on,
    () => false
  )
}
