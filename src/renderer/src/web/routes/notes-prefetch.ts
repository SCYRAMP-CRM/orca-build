import { useEffect } from 'react'
import { defaultNotesClient } from './notes-default-client'
import { notesEngineFor } from './notes-engine'
import { installNotesSignOutGuard } from './notes-sign-out-guard'

let started = false

function prefetchNotes(): void {
  started = true
  void import('./WebNotes').catch(() => {})
  void notesEngineFor(defaultNotesClient)
    .prefetch()
    .catch(() => {})
}

/**
 * Once per page load, when the page is idle: fetch the Notes screen's code and bring the copy on this device up to
 * date (no CRM call when it was checked within five minutes), so the first Alt+N already has the notes.
 */
export function useNotesPrefetch(enabled: boolean): void {
  useEffect(() => (enabled ? installNotesSignOutGuard() : undefined), [enabled])
  useEffect(() => {
    if (!enabled || started || typeof window === 'undefined') {
      return
    }
    const wait = window.setTimeout(() => {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(prefetchNotes, { timeout: 10_000 })
      } else {
        prefetchNotes()
      }
    }, 2000)
    return () => window.clearTimeout(wait)
  }, [enabled])
}
