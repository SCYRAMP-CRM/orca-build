import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { isNotesShortcut } from './web-notes-model'

export const OPEN_NOTES_EVENT = 'orca:open-notes'

/**
 * Alt+N opens the CRM notes from anywhere on the page. Capture phase: terminals and editors swallow
 * keydown on their own textareas. While the notes are open the overlay itself owns Alt+N and Escape,
 * so it can save an unsaved note before it closes.
 */
export function useNotesShortcut(): {
  open: boolean
  setOpen: Dispatch<SetStateAction<boolean>>
} {
  const [open, setOpen] = useState(false)

  // Something else asks for the notes (a sign-out that found unsent changes; the way back after the sign-in ended).
  useEffect(() => {
    const ask = (): void => setOpen(true)
    window.addEventListener(OPEN_NOTES_EVENT, ask)
    return () => window.removeEventListener(OPEN_NOTES_EVENT, ask)
  }, [])

  useEffect(() => {
    if (open) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || !isNotesShortcut(event)) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setOpen(true)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open])

  return { open, setOpen }
}
