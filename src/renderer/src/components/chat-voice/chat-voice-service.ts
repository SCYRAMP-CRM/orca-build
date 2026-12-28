// Where the voice service is, and whether this address has one. The Dev connector serves it under
// /orca-voice on the app's own origin. Anywhere it is not served, the old Call stays as it was.
import { useSyncExternalStore } from 'react'

export const CHAT_VOICE_BASE =
  typeof window === 'undefined' ? '/orca-voice' : `${window.location.origin}/orca-voice`

const STATUS_MS = 10_000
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

async function ask(): Promise<void> {
  try {
    // Answered without starting the service, so merely showing the button costs nothing.
    const response = await fetch(`${CHAT_VOICE_BASE}/status`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(STATUS_MS)
    })
    const status = response.ok
      ? ((await response.json()) as { voice?: unknown; bridge?: unknown } | null)
      : null
    served = status?.voice === true
    bridge = status?.bridge === 'pc' ? 'pc' : 'page'
  } catch {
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
