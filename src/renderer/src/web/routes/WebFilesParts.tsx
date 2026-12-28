import { useRef, useState } from 'react'
import { ChevronRight, DownloadIcon, LockIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { leaveLocalEntry } from '../direct-entry/local-entry-profile'
import { FilesError, filesDownload, type Place } from './files-client'

export type Crumb = { label: string; place: Place }

export function Crumbs({
  crumbs,
  go
}: {
  crumbs: Crumb[]
  go: (place: Place) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <nav
      aria-label={t('web.files.path', 'Where you are')}
      className="flex flex-wrap items-center gap-0.5"
    >
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1
        return (
          <span key={index} className="flex min-w-0 items-center gap-0.5">
            {index ? (
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="max-w-[60vw] sm:max-w-md"
              aria-current={last ? 'page' : undefined}
              onClick={() => go(crumb.place)}
            >
              <span className="truncate">{crumb.label}</span>
            </Button>
          </span>
        )
      })}
    </nav>
  )
}

/** Up and Down move between the rows of a list, so a keyboard needs no more than Tab and Enter. */
export function RowList({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  const list = useRef<HTMLUListElement>(null)
  return (
    <ul
      ref={list}
      aria-label={label}
      className="divide-y divide-border rounded-xl border border-border"
      onKeyDown={(event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
          return
        }
        const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])]
        const at = rows.indexOf(document.activeElement as HTMLElement)
        const next = rows[at + (event.key === 'ArrowDown' ? 1 : -1)]
        if (next) {
          event.preventDefault()
          next.focus()
        }
      }}
    >
      {children}
    </ul>
  )
}

export function LockedRow({ name }: { name: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <li className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
      <LockIcon aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 break-all">{name}</span>
      <span className="shrink-0">{t('web.files.locked', 'No access')}</span>
    </li>
  )
}

export function Notice({
  title,
  detail,
  action,
  alert
}: {
  title: string
  detail?: string
  action?: React.ReactNode
  alert?: boolean
}): React.JSX.Element {
  return (
    <div
      role={alert ? 'alert' : 'status'}
      className="space-y-1 rounded-xl border border-border p-4 text-sm"
    >
      <p className="font-medium">{title}</p>
      {detail ? <p className="break-words text-muted-foreground">{detail}</p> : null}
      {action ? <div className="pt-2">{action}</div> : null}
    </div>
  )
}

export function Loading(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t('web.files.loading', 'Loading…')}
    </p>
  )
}

/** Starts a download; if the CRM or storage cannot give the file, says why right beside the button instead of doing nothing. */
export function DownloadButton({
  where,
  version,
  variant = 'outline'
}: {
  where: { mount: string; project: string; id: string }
  version: string
  variant?: 'outline' | 'ghost'
}): React.JSX.Element {
  const t = useTranslate()
  const [problem, setProblem] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  const why = (error: unknown): string => {
    if (error instanceof FilesError) {
      if (error.message) {
        return error.message
      }
      if (error.kind === 'signed_out') {
        return t(
          'web.files.downloadSignedOut',
          'The sign-in has ended. Sign in again, then try the download again.'
        )
      }
      if (error.kind === 'forbidden') {
        return t('web.files.downloadForbidden', 'The CRM does not let this account open this file.')
      }
      if (error.kind === 'not_found') {
        return t(
          'web.files.downloadNotFound',
          'This copy cannot be found. It may have been removed in the CRM or its storage.'
        )
      }
      if (error.kind === 'unavailable') {
        return t(
          'web.files.downloadUnavailable',
          'The CRM or the file storage cannot be reached right now. Try again in a moment.'
        )
      }
    }
    return t('web.files.downloadFailed', 'This could not be downloaded. Try again.')
  }
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        variant={variant}
        size="sm"
        onClick={() => {
          setProblem(null)
          setStarted(false)
          filesDownload(where, version).then(
            () => setStarted(true),
            (error: unknown) => setProblem(why(error))
          )
        }}
      >
        <DownloadIcon aria-hidden />
        {t('web.files.download', 'Download')}
      </Button>
      {started && !problem ? (
        <span role="status" className="max-w-xs text-sm break-words text-muted-foreground">
          {t(
            'web.files.downloadStarted',
            'The download has started. If nothing is saved, look in your browser’s downloads.'
          )}
        </span>
      ) : null}
      {problem ? (
        <span role="alert" className="max-w-xs text-sm break-words text-muted-foreground">
          {problem}
        </span>
      ) : null}
    </span>
  )
}

/** The words for a failed read. `retry` is offered where trying again can help. */
export function Failure({
  error,
  retry
}: {
  error: FilesError
  retry: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const again = (
    <Button variant="outline" size="sm" onClick={retry}>
      {t('web.files.retry', 'Try again')}
    </Button>
  )
  switch (error.kind) {
    case 'off':
      return (
        <Notice
          title={t('web.files.off', 'The Files page is turned off on this computer')}
          detail={
            error.message || t('web.files.offDetail', 'The owner of this computer can turn it on.')
          }
        />
      )
    case 'signed_out':
      return (
        <Notice
          alert
          title={t('web.files.signedOut', 'The CRM sign-in has ended')}
          detail={
            error.code === 'signed_out' && error.message
              ? error.message
              : t('web.files.signedOutDetail', 'Sign in again to carry on.')
          }
          action={
            <Button variant="outline" size="sm" onClick={leaveLocalEntry}>
              {t('web.files.signInAgain', 'Sign in again')}
            </Button>
          }
        />
      )
    case 'forbidden':
      return (
        <Notice
          alert
          title={t('web.files.noAccess', 'This account may not open this')}
          detail={t('web.files.noAccessDetail', 'The CRM does not give this account access to it.')}
        />
      )
    case 'not_found':
      return (
        <Notice
          alert
          title={t('web.files.notFound', 'Not found')}
          detail={t('web.files.notFoundDetail', 'It may have been removed or moved in the CRM.')}
          action={again}
        />
      )
    default:
      return (
        <Notice
          alert
          title={t('web.files.error', 'This could not be loaded')}
          detail={
            error.kind === 'unavailable'
              ? t(
                  'web.files.errorDetail',
                  'The CRM or the file storage cannot be reached right now.'
                )
              : error.message || t('web.files.errorOther', 'Something went wrong.')
          }
          action={again}
        />
      )
  }
}
