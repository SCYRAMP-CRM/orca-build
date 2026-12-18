import { useSyncExternalStore } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/**
 * A phone: the main pointer is a finger and the screen is narrow (portrait) or short (landscape).
 * A tablet or a laptop touch screen is bigger than both limits and keeps the desktop layout, and
 * a desktop browser window with a mouse never matches, however narrow it is made.
 */
export const PHONE_LAYOUT_MEDIA = '(pointer: coarse) and ((max-width: 700px) or (max-height: 500px))'

/**
 * Touch device in the installed app or the browser, with any screen size: the Tab / arrows key row
 * is shown on these because a software keyboard has no Tab key.
 */
export const TOUCH_KEYS_MEDIA = '(pointer: coarse)'

/** True only in the web client: the desktop app keeps its own layout whatever the window size. */
export function isPhoneLayout(): boolean {
  return (
    isWebClientLocation() &&
    typeof window !== 'undefined' &&
    window.matchMedia?.(PHONE_LAYOUT_MEDIA).matches === true
  )
}

function subscribeMedia(query: string, onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) {
    return () => {}
  }
  const list = window.matchMedia(query)
  list.addEventListener?.('change', onChange)
  return () => list.removeEventListener?.('change', onChange)
}

/** Re-renders when the screen crosses the phone limits (rotation, split screen). */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(
    (onChange) => subscribeMedia(PHONE_LAYOUT_MEDIA, onChange),
    isPhoneLayout,
    () => false
  )
}

/**
 * Whether the Tab / arrows key row and the suggestion button show: any device whose main pointer is
 * a finger, in the browser or the installed app alike (`standalone` does not change the answer, so a
 * desktop PWA with a mouse never shows them and a phone always does).
 */
export function shouldShowTouchKeys(env: { coarsePointer: boolean; standalone?: boolean }): boolean {
  return env.coarsePointer
}

export function isTouchKeyDevice(): boolean {
  return (
    typeof window !== 'undefined' &&
    shouldShowTouchKeys({
      coarsePointer: window.matchMedia?.(TOUCH_KEYS_MEDIA).matches === true,
      standalone: window.matchMedia?.('(display-mode: standalone)').matches === true
    })
  )
}

/** Re-renders when the main pointer changes (a keyboard-and-mouse dock on a tablet). */
export function useTouchKeyDevice(): boolean {
  return useSyncExternalStore(
    (onChange) => subscribeMedia(TOUCH_KEYS_MEDIA, onChange),
    isTouchKeyDevice,
    () => false
  )
}
