import { useCallback, useEffect, useRef, useState } from 'react'
import { FolderIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WebCrmSignIn } from '../direct-entry/WebCrmSignIn'
import { useTranslate } from '@/i18n/use-translate'
import {
  FilesError,
  NOWHERE,
  filesGet,
  placeFromLocation,
  placeQuery,
  type MountsAnswer,
  type Place
} from './files-client'
import { useLoad } from './files-load'
import { Crumbs, Failure, Loading, Notice, RowList } from './WebFilesParts'
import { MountView } from './WebFilesBrowse'

function MappingProblems({ answer }: { answer: MountsAnswer }): React.JSX.Element | null {
  const t = useTranslate()
  if (!answer.problems.length) {
    return null
  }
  return (
    <div role="alert" className="space-y-2 rounded-xl border border-border p-4 text-sm">
      <p className="font-medium">
        {t('web.files.mappingProblems', 'The folder list on this computer has a problem')}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        {answer.problems.map((problem, index) => (
          <li key={index} className="break-words">
            {problem.entry
              ? `${t('web.files.entry', 'Entry {{number}}', { number: problem.entry })}${
                  problem.name ? ` (“${problem.name}”)` : ''
                }: ${problem.message}`
              : problem.message}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">
        {t(
          'web.files.mappingHelp',
          'Fix the file and reload this page. Entries without a problem still work.'
        )}
      </p>
    </div>
  )
}

function Top({
  load,
  go,
  reload
}: {
  load: ReturnType<typeof useLoad<MountsAnswer>>[0]
  go: (place: Place) => void
  reload: () => void
}): React.JSX.Element {
  const t = useTranslate()
  if (load.kind === 'loading') {
    return <Loading />
  }
  if (load.kind === 'error') {
    return load.error.status === 404 && load.error.kind !== 'off' ? (
      <Notice
        title={t('web.files.notServed', 'The Files page is turned off on this computer')}
        detail={t(
          'web.files.notServedDetail',
          'The owner of this computer turns it on. This address may also not serve it: open the page on the address that has it.'
        )}
      />
    ) : (
      <Failure error={load.error} retry={reload} />
    )
  }
  const answer = load.data
  return (
    <div className="space-y-4">
      <MappingProblems answer={answer} />
      {answer.mounts.length ? (
        <RowList label={t('web.files.folders', 'Folders')}>
          {answer.mounts.map((mount) => (
            <li key={mount.name}>
              <Button
                data-row=""
                variant="ghost"
                className="h-auto w-full min-w-0 justify-start rounded-none px-3 py-3"
                onClick={() => go({ ...NOWHERE, mount: mount.name })}
              >
                <FolderIcon aria-hidden className="size-4 shrink-0" />
                <span className="truncate">{mount.name}</span>
              </Button>
            </li>
          ))}
        </RowList>
      ) : answer.problems.length ? null : (
        <Notice title={t('web.files.noMounts', 'The folder list is empty')} />
      )}
    </div>
  )
}

export default function WebFiles(): React.JSX.Element {
  const t = useTranslate()
  const [signedIn, setSignedIn] = useState(0)
  const [place, setPlace] = useState<Place>(() => placeFromLocation(window.location.search))
  const dirty = useRef(false)
  const reportDirty = useCallback((value: boolean) => {
    dirty.current = value
  }, [])
  const [mounts, reloadMounts] = useLoad<MountsAnswer>(`mounts:${signedIn}`, (signal) =>
    filesGet('mounts', {}, signal)
  )
  useEffect(() => {
    const restore = (): void => setPlace(placeFromLocation(window.location.search))
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (dirty.current) {
        event.preventDefault()
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  const go = useCallback(
    (next: Place): void => {
      if (
        dirty.current &&
        !window.confirm(t('web.files.leave', 'You have changes that are not saved. Leave anyway?'))
      ) {
        return
      }
      dirty.current = false
      window.history.pushState(null, '', `${window.location.pathname}${placeQuery(next)}`)
      setPlace(next)
    },
    [t]
  )
  const known =
    mounts.kind === 'ready'
      ? mounts.data.mounts.find((mount) => mount.name === place.mount)
      : undefined
  // Opened by its address with no CRM sign-in in this browser: the one sign-in card, then the page.
  if (
    mounts.kind === 'error' &&
    mounts.error.status === 401 &&
    mounts.error.code === 'sign_in_required'
  ) {
    return <WebCrmSignIn onSignedIn={() => setSignedIn((n) => n + 1)} />
  }
  return (
    <section className="mx-auto w-full max-w-4xl space-y-4 px-4 py-6 sm:px-8">
      <h1 className="text-2xl font-semibold">{t('web.files.title', 'Files')}</h1>
      {mounts.kind === 'ready' && !mounts.data.saving ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'web.files.savingOffTop',
            'Saving is turned off on this computer: files can be opened and downloaded only.'
          )}
        </p>
      ) : null}
      {place.mount && (known || mounts.kind === 'loading') ? (
        known ? (
          <MountView mount={known.name} place={place} go={go} reportDirty={reportDirty} />
        ) : (
          <Loading />
        )
      ) : place.mount && mounts.kind === 'ready' ? (
        <>
          <Crumbs crumbs={[{ label: t('web.files.title', 'Files'), place: NOWHERE }]} go={go} />
          <Failure error={new FilesError(404, 'not_found', '')} retry={reloadMounts} />
        </>
      ) : (
        <Top load={mounts} go={go} reload={reloadMounts} />
      )}
    </section>
  )
}
