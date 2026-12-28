import { scopedCrmStorageKey } from '@/web/routes/crm-account-storage'
import { createLocalLayoutsBackend, browserLayoutsStorage } from './chat-layouts-backend'
import { ACTIVE_LAYOUT_KEY, createChatLayoutsStore } from './chat-layouts-store'

/** Where the saved list is kept. The key is scoped to the signed-in person on this browser, like the other per-person keys. */
export const CHAT_LAYOUTS_KEY = 'orca:chat-layouts:v1'

/** The key for this person, or null while who is signed in is not known yet. */
export function personalKey(base: string): string | null {
  try {
    return scopedCrmStorageKey(base)
  } catch {
    return null
  }
}

export const useChatLayoutsStore = createChatLayoutsStore(
  createLocalLayoutsBackend(browserLayoutsStorage(), () => personalKey(CHAT_LAYOUTS_KEY)),
  browserLayoutsStorage(),
  () => personalKey(ACTIVE_LAYOUT_KEY)
)
