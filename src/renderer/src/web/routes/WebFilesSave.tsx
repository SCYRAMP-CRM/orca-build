import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { FilesError, filesGet, formatSize, type VersionsAnswer } from './files-client'
import { useLoad } from './files-load'
import { DownloadButton, Failure, Loading, Notice } from './WebFilesParts'

export type Saving =
  | { kind: 'idle' }
  | { kind: 'saving'; percent: number }
  | { kind: 'saved'; version: number }
  | { kind: 'changed'; message: string }
  | { kind: 'failed'; message: string }

export type Where = { mount: string; project: string; id: string }

export function Versions({ where, etag }: { where: Where; etag: string }): React.JSX.Element {
  const t = useTranslate()
  const [load, reload] = useLoad<VersionsAnswer>(`versions:${where.id}:${etag}`, (signal) =>
    filesGet('versions', where, signal)
  )
  if (load.kind === 'loading') {
    return <Loading />
  }
  if (load.kind === 'error') {
    return <Failure error={load.error} retry={reload} />
  }
  const date = (value: string | null): string => {
    const parsed = value ? new Date(value) : null
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toLocaleString() : ''
  }
  return (
    <ul
      aria-label={t('web.files.versions', 'Versions')}
      className="divide-y divide-border rounded-xl border border-border text-sm"
    >
      <li className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0 break-words">
          <span className="font-medium">
            {t('web.files.versionCurrent', 'Version {{number}} (current)', {
              number: load.data.current.number
            })}
          </span>
          {load.data.current.size !== null ? ` · ${formatSize(load.data.current.size)}` : ''}
        </span>
        <DownloadButton where={where} version="current" variant="ghost" />
      </li>
      {load.data.older.map((version) => (
        <li
          key={version.number}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        >
          <span className="min-w-0 break-words">
            {t('web.files.versionOld', 'Version {{number}}', { number: version.number })}
            {version.size !== null ? ` · ${formatSize(version.size)}` : ''}
            <span className="block text-muted-foreground">
              {[
                version.savedBy
                  ? t('web.files.replacedBy', 'replaced by {{name}}', { name: version.savedBy })
                  : t('web.files.replaced', 'replaced'),
                date(version.replacedAt)
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <DownloadButton where={where} version={String(version.number)} variant="ghost" />
        </li>
      ))}
    </ul>
  )
}

export function SaveStatus({
  saving,
  reload
}: {
  saving: Saving
  reload: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (saving.kind === 'saving') {
    return (
      <div role="status" className="space-y-1 text-sm">
        <progress className="h-1.5 w-full" max={100} value={saving.percent} />
        <p className="text-muted-foreground">{t('web.files.saving', 'Saving…')}</p>
      </div>
    )
  }
  if (saving.kind === 'saved') {
    return (
      <p role="status" className="text-sm">
        {t('web.files.saved', 'Saved as version {{number}}. The earlier version is kept.', {
          number: saving.version
        })}
      </p>
    )
  }
  if (saving.kind === 'changed') {
    return (
      <Notice
        alert
        title={
          saving.message ||
          t(
            'web.files.changed',
            'Someone saved this file while you were editing it. Nothing was overwritten.'
          )
        }
        detail={t(
          'web.files.changedDetail',
          'Your text is still here. Copy it if you need it, then load the newer version.'
        )}
        action={
          <Button variant="outline" size="sm" onClick={reload}>
            {t('web.files.loadNewer', 'Load the newer version')}
          </Button>
        }
      />
    )
  }
  if (saving.kind === 'failed') {
    return (
      <Notice
        alert
        title={t('web.files.saveFailed', 'This was not saved')}
        detail={saving.message}
      />
    )
  }
  return null
}

export function describe(error: unknown, t: ReturnType<typeof useTranslate>): Saving {
  if (error instanceof FilesError) {
    if (error.kind === 'changed') {
      return { kind: 'changed', message: error.message }
    }
    const message =
      error.kind === 'forbidden'
        ? t('web.files.cannotChange', 'The CRM does not let this account change this file.')
        : error.kind === 'signed_out'
          ? t(
              'web.files.signedOutSave',
              'The sign-in has ended. Reload the page and sign in again.'
            )
          : error.kind === 'unavailable'
            ? t(
                'web.files.saveUnavailable',
                'The CRM or the file storage cannot be reached. Try again.'
              )
            : error.message || t('web.files.errorOther', 'Something went wrong.')
    return { kind: 'failed', message }
  }
  return { kind: 'failed', message: t('web.files.errorOther', 'Something went wrong.') }
}
