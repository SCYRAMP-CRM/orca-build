import { useSyncExternalStore } from 'react'
import { useAndroidWebView } from '@/lib/phone-layout/android-web-view'
import { usePhoneLayout, useTouchKeyDevice } from '@/lib/phone-layout/phone-layout'

/** An open fold or a small tablet: touch, and too narrow for two chats side by side. */
const NARROW_TOUCH_QUERY = '(max-width: 999px)'

function subscribeNarrow(onChange: () => void): () => void {
  const list = window.matchMedia?.(NARROW_TOUCH_QUERY)
  list?.addEventListener?.('change', onChange)
  return () => list?.removeEventListener?.('change', onChange)
}

function narrowNow(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.(NARROW_TOUCH_QUERY).matches === true
}

/**
 * Phone, closed fold and open fold show one screen with every tab in one row (screens stay saved apart). A computer,
 * even with a narrow window, keeps its screens: only touch devices and the installed Android view count.
 */
export function useOneScreenMode(): boolean {
  const phone = usePhoneLayout()
  const embedded = useAndroidWebView()
  const touch = useTouchKeyDevice()
  const narrow = useSyncExternalStore(subscribeNarrow, narrowNow, () => false)
  return phone || Boolean(embedded) || (touch && narrow)
}
