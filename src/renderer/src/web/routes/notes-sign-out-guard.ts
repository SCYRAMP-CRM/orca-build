import { setSignOutGuard } from '../direct-entry/local-entry-profile'
import { defaultNotesClient } from './notes-default-client'
import { notesEngineFor } from './notes-engine'
import { OPEN_NOTES_EVENT } from './web-notes-shortcut'

export const NOTES_UNSENT_EVENT = 'orca:notes-unsent'

/**
 * Why: the one sign-out ends the Notes copy on this device too. It sends what waits first. If changes still cannot be sent, the
 * sign-out stops and Notes opens with the usual question (keep my notes / sign out anyway), so nothing is lost without a say.
 */
export function installNotesSignOutGuard(): () => void {
  setSignOutGuard(async () => {
    const result = await notesEngineFor(defaultNotesClient).signOut()
    if (result.done) {
      return true
    }
    window.dispatchEvent(new Event(OPEN_NOTES_EVENT))
    // The screen mounts a moment after it is asked for; the count is sent again once it listens.
    for (const wait of [50, 400]) {
      setTimeout(
        () => window.dispatchEvent(new CustomEvent(NOTES_UNSENT_EVENT, { detail: result.pending })),
        wait
      )
    }
    return false
  })
  return () => setSignOutGuard(null)
}
