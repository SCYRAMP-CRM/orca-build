// Where the voice service is, and whether this address has one. The Dev connector serves it under
// /orca-voice on the app's own origin. Anywhere it is not served, the old Call stays as it was.
import { useSyncExternalStore } from 'react'

export const CHAT_VOICE_BASE =
  typeof window === 'undefined' ? '/orca-voice' : `${window.location.origin}/orca-voice`

const STATUS_MS = 10_000
// A request that gets no answer is asked again: after 2 s, then twice as long each time, up to 30 s.
const RETRY_MS = 2_000
const RETRY_MAX_MS = 30_000
// Null until the server has answered, so that neither call control flashes up first.
let served: boolean | null = null
// Who reads the chats and carries out what is said: this computer's voice service ("pc": no page needed) or the open page.
let bridge: 'pc' | 'page' = 'page'
let asked = false
const listeners = new Set<() => void>()

/** A packaged desktop page has no web address, so no server there can serve voice. */
function onWebAddress(): boolean {
  return typeof window !== 'undefined' && window.location.protocol.startsWith('http')
}

function askLater(ms: number): void {
  setTimeout(() => void ask(Math.min(ms * 2, RETRY_MAX_MS)), ms)
}

async function ask(retryMs = RETRY_MS): Promise<void> {
  try {
    // Answered without starting the service, so merely showing the button costs nothing.
    const response = await fetch(`${CHAT_VOICE_BASE}/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(STATUS_MS)
    })
    // A restarting server answers with an error, which says nothing about whether it has voice.
    if (response.status >= 500) {
      askLater(retryMs)
      return
    }
    const status = response.ok
      ? ((await response.json()) as { voice?: unknown; bridge?: unknown } | null)
      : null
    served = status?.voice === true
    bridge = status?.bridge === 'pc' ? 'pc' : 'page'
  } catch (error) {
    // A body that is not JSON is still an answer. Anything else means nothing came back, and
    // keeping that as "no" would leave the old Call on the page until a reload.
    if (!(error instanceof SyntaxError)) {
      askLater(retryMs)
      return
    }
    served = false
  }
  for (const listener of listeners) {
    listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!asked && onWebAddress()) {
    asked = true
    void ask()
  }
  return () => {
    listeners.delete(listener)
  }
}

/** Who reads and writes the chats in a talk started now. Only one side ever does: the service honours what the page says here. */
export function chatVoiceBridgeMode(): 'pc' | 'page' {
  return bridge
}

/** True where voice replaces the old Call, false where the old Call stays, null while asking. */
export function useChatVoiceServed(): boolean | null {
  return useSyncExternalStore(
    subscribe,
    () => (onWebAddress() ? served : false),
    () => null
  )
}

export function useChatVoiceAvailable(): boolean {
  return useChatVoiceServed() === true
}
