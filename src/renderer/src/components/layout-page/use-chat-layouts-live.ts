import { useEffect } from 'react'
import { CHAT_LAYOUTS_KEY, personalKey, useChatLayoutsStore } from './chat-layouts-local'

/** While the window is open: read the list now, and again when another tab of this browser changes it. No polling. */
export function useChatLayoutsLive(open: boolean): void {
  useEffect(() => {
    if (!open) {
      return
    }
    void useChatLayoutsStore.getState().load()
    const reread = (event: StorageEvent): void => {
      // A null key is a clear of the whole storage; any other key is somebody else's.
      if (event.key === null || event.key === personalKey(CHAT_LAYOUTS_KEY)) {
        void useChatLayoutsStore.getState().load()
      }
    }
    window.addEventListener('storage', reread)
    return () => window.removeEventListener('storage', reread)
  }, [open])
}
