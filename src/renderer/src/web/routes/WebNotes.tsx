import { useEffect, useState } from 'react'
import { Loader2Icon, RefreshCwIcon, StickyNoteIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { NotesClient } from './web-notes-client'
import { defaultNotesClient } from './notes-default-client'
import { useWebNotes } from './use-web-notes'
import { WebNotesEditor } from './WebNotesEditor'
import { WebNotesList } from './WebNotesList'
import { WebNotesSignIn } from './WebNotesSignIn'
import {
  endLocalEntrySession,
  clearReturnTo,
  localEntryExpected,
  markNotesShown,
  useLocalEntryCrmScreens,
  signOutOfLocalEntry
} from '../direct-entry/local-entry-profile'
import { NOTES_UNSENT_EVENT } from './notes-sign-out-guard'

/**
 * Notes: the CRM's private notebook, a native screen (Alt+N or Search pages > Notes). Same notes as the
 * notebook in SamCRM (entity type "user"). On Build the Orca server relays them to the CRM with the one sign-in of Orca itself:
 * this screen has no sign-in form then. A host without that sign-in (an older one) still shows its form.
 * Escape and Alt+N close it in the capture phase, because terminals and editors underneath swallow keydown.
 */
export function WebNotes({
  onClose,
  client
}: {
  onClose: () => void
  client?: NotesClient | null
}): React.JSX.Element {
  const t = useTranslate()
  const api = client === undefined ? defaultNotesClient : client
  const state = useWebNotes(api, onClose)
  const { root, load, refresh, requestClose, checking, checkError, engine, save, notices } = state
  // Set when a sign-out found changes the CRM has not received: how many.
  const [unsent, setUnsent] = useState<number | null>(null)
  const failure = load.kind === 'failed' ? load.failure : null
  // The one sign-in of Orca has ended: this screen does not ask for another. The page goes to Orca's sign-in and comes back here.
  // Only a host that has no sign-in of its own for Orca (an older one) still gets this screen's form, never a host that has one.
  const hostSignIn = useLocalEntryCrmScreens()
  const [ending, setEnding] = useState(false)
  useEffect(() => {
    if (failure === 'signed-out') {
      setEnding(endLocalEntrySession())
    }
  }, [failure])
  const ownForm =
    failure === 'signed-out' && !ending && hostSignIn !== 'sign-in' && hostSignIn !== 'on'
  useEffect(() => {
    markNotesShown(true)
    // The way back (after an ended sign-in) has led here.
    clearReturnTo()
    // A sign-out chosen elsewhere that found changes the CRM has not received: say so here.
    const unsentCount = (event: Event): void => setUnsent((event as CustomEvent<number>).detail)
    window.addEventListener(NOTES_UNSENT_EVENT, unsentCount)
    return () => {
      markNotesShown(false)
      window.removeEventListener(NOTES_UNSENT_EVENT, unsentCount)
    }
  }, [])

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={t('web.notes.title', 'Notes')}
      data-web-notes=""
      className="fixed inset-0 z-[1100] flex flex-col bg-background text-foreground outline-none"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <StickyNoteIcon aria-hidden className="size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold">{t('web.notes.title', 'Notes')}</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {t('web.notes.subtitle', 'Your private notebook, the same one the CRM keeps.')}
          </p>
        </div>
        {load.kind === 'ready' && engine ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 pointer-coarse:size-11"
            aria-label={t('web.notes.refresh', 'Refresh notes')}
            title={t('web.notes.refreshTitle', 'Check the CRM for changes now')}
            disabled={checking}
            onClick={() => void engine.check(true)}
          >
            <RefreshCwIcon aria-hidden className={checking ? 'animate-spin' : undefined} />
          </Button>
        ) : null}
        {load.kind === 'ready' && engine ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="pointer-coarse:h-11"
            onClick={() => {
              if (localEntryExpected()) {
                // The one sign-out: it sends what waits, asks first when something cannot be sent, then ends everything.
                void signOutOfLocalEntry()
                return
              }
              void engine.signOut().then((result) => setUnsent(result.done ? null : result.pending))
            }}
          >
            {t('web.notes.signOut', 'Sign out')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9 pointer-coarse:size-11"
          aria-label={t('web.notes.close', 'Close notes')}
          title={t('web.notes.closeTitle', 'Close (Esc)')}
          onClick={() => void requestClose()}
        >
          <XIcon aria-hidden />
        </Button>
      </header>

      {failure === 'signed-out' && api && ownForm ? (
        <WebNotesSignIn
          client={api}
          onSignedIn={() => void refresh()}
          onRefused={() => void engine?.refused()}
        />
      ) : failure === 'signed-out' && !ownForm ? (
        <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
          {ending ? <Loader2Icon aria-hidden className="size-4 animate-spin" /> : null}
          {ending
            ? t('web.notes.signingInAgain', 'Your sign-in has ended. Opening the sign-in…')
            : t('web.notes.signInToOrca', 'Sign in to Orca to see your notes.')}
        </div>
      ) : failure ? (
        <div role="status" className="m-auto max-w-md space-y-3 p-6 text-center">
          <p className="font-medium">
            {failure === 'signed-out'
              ? t('web.notes.signedOut', 'Sign in to the CRM to see your notes.')
              : failure === 'unavailable'
                ? t('web.notes.unavailable', 'Notes are not turned on for this computer.')
                : t('web.notes.loadFailed', 'The notes could not be loaded.')}
          </p>
          <div className="flex justify-center gap-2">
            {failure === 'signed-out' ? (
              <Button asChild variant="default" size="sm">
                <a href="/?page=crm">{t('web.notes.signIn', 'Open the CRM sign-in')}</a>
              </Button>
            ) : null}
            {failure !== 'unavailable' ? (
              <Button type="button" variant="outline" size="sm" onClick={() => void refresh()}>
                {t('web.notes.retry', 'Try again')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : load.kind === 'loading' ? (
        <div role="status" className="m-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon aria-hidden className="size-4 animate-spin" />
          {t('web.notes.loading', 'Loading notes…')}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row md:p-4">
          <WebNotesList state={state} />

          <WebNotesEditor state={state} />
        </div>
      )}
      {checkError && load.kind === 'ready' ? (
        <p
          role="status"
          className="shrink-0 border-t border-border px-4 py-1.5 text-xs text-muted-foreground"
        >
          {t(
            'web.notes.checkFailed',
            'Could not reach the CRM. Showing the notes kept on this device.'
          )}
        </p>
      ) : null}
      {notices.length > 0 && load.kind === 'ready' ? (
        <div
          role="status"
          data-web-notes-notice=""
          className="flex shrink-0 items-start gap-2 border-t border-border bg-amber-500/10 px-4 py-2 text-sm"
        >
          <p className="flex-1">{notices.join(' ')}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => engine?.dismissNotices()}
          >
            {t('web.notes.noticeOk', 'OK')}
          </Button>
        </div>
      ) : null}
      {unsent !== null ? (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-destructive/10 px-4 py-2 text-sm text-destructive"
        >
          <span className="flex-1">
            {t(
              'web.notes.unsentOnSignOut',
              '{{count}} changes have not reached the CRM yet. Signing out now loses them.',
              { count: unsent }
            )}
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => setUnsent(null)}>
            {t('web.notes.keepNotes', 'Keep my notes')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() =>
              void engine?.signOut(true).then(() => {
                setUnsent(null)
                if (localEntryExpected()) {
                  void signOutOfLocalEntry(true)
                }
              })
            }
          >
            {t('web.notes.signOutAnyway', 'Sign out anyway')}
          </Button>
        </div>
      ) : save.state === 'failed' ? (
        <p
          role="alert"
          className="shrink-0 border-t border-border bg-destructive/10 px-4 py-2 text-sm text-destructive"
        >
          {t('web.notes.couldNotSave', 'Could not save: {{reason}}', { reason: save.reason ?? '' })}
        </p>
      ) : null}
    </div>
  )
}
