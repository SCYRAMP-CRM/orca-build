import { useSyncExternalStore } from 'react'

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => matchMedia(query).matches
  )
}

/**
 * is narrow. An unfolded Fold is wider than 640px and is still a phone, so width alone is not the
 * test. Chats' chat.css uses the same two conditions.
 */
export const PHONE = '(pointer: coarse), (max-width: 639px)'
export const usePhone = () => useMediaQuery(PHONE)
