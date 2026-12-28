import { useEffect, type RefObject } from 'react'
import { registerNotesBack } from '@/lib/phone-layout/android-web-view'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { isNotesShortcut } from './web-notes-model'

/**
 * Keys of the Notes screen: Escape and Alt+N close it (capture phase, because terminals and editors underneath
 * swallow keydown) unless a menu or dialog inside it owns the key; Ctrl/Cmd+S saves; the phone's Back closes it.
 */
export function useNotesKeys(
  root: RefObject<HTMLDivElement | null>,
  requestClose: () => Promise<void>,
  save: () => Promise<boolean>
): void {
  const closeLatest = useLatestHandler(requestClose)
  useEffect(() => registerNotesBack(() => void closeLatest()), [closeLatest])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (isNotesShortcut(event) && !event.repeat) {
        // Alt+N again closes the notes, saving first.
        event.preventDefault()
        event.stopPropagation()
        void closeLatest()
        return
      }
      if (event.key !== 'Escape' || event.isComposing) {
        return
      }
      const layer = root.current
      const inner = layer
        ? [
            ...layer.querySelectorAll(
              '[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]'
            )
          ].some((el) => el !== layer && el.getAttribute('data-state') !== 'closed')
        : false
      if (inner) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      void closeLatest()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [closeLatest, root])

  // Ctrl/Cmd+S saves, as in any editor.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [save])
}
