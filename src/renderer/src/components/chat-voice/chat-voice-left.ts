// Chats the talk has left. Their read is held for a short while so that a sentence already on its way to one of them
// still reaches it (and nothing else does).
import type { ChatVoiceBridge } from './chat-voice-bridge'

const LEFT_HOLD_MS = 90_000
const left = new Map<string, { bridge: ChatVoiceBridge; timer: ReturnType<typeof setTimeout> }>()

export function releaseLeft(): void {
  for (const { bridge: held, timer } of left.values()) {
    clearTimeout(timer)
    held.close()
  }
  left.clear()
}

export function keepLeft(key: string, held: ChatVoiceBridge): void {
  left.get(key)?.bridge.close()
  const timer = setTimeout(() => {
    left.delete(key)
    held.close()
  }, LEFT_HOLD_MS)
  left.set(key, { bridge: held, timer })
}

export const leftKeys = (): Set<string> => new Set(left.keys())
export const leftBridge = (key: string): ChatVoiceBridge | null => left.get(key)?.bridge ?? null
