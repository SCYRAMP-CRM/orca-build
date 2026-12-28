import { useEffect, useRef, useState } from 'react'
import { HistoryIcon, UploadIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  FilesError,
  filesGet,
  filesSave,
  formatSize,
  type FileRow,
  type SaveAnswer,
  type SavingFlag
} from './files-client'
import { useLoad } from './files-load'
import { DownloadButton, Failure, Loading } from './WebFilesParts'
import { SaveStatus, Versions, describe, type Saving, type Where } from './WebFilesSave'

const MAX_SAVE_BYTES = 256 * 1024 * 1024
type TextAnswer = Omit<FileRow, 'text'> & SavingFlag & { text: string }

export function FileView({
  mount,
  project,
  file,
  back,
  changed,
  dirty,
  savingOff
}: {
  mount: string
  project: string
  /** The owner has not allowed saving on this computer: the file is read only for everyone. */
  savingOff: boolean
  file: FileRow
  back: () => void
  changed: () => void
  dirty: React.MutableRefObject<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const where: Where = { mount, project, id: file.id }
  const [etag, setEtag] = useState(file.etag)
  const [showVersions, setShowVersions] = useState(false)
  const [saving, setSaving] = useState<Saving>({ kind: 'idle' })
  const [text, reloadText] = useLoad<TextAnswer>(`text:${file.id}`, (signal) =>
    file.text
      ? filesGet<TextAnswer>('text', where, signal)
      : Promise.reject(new FilesError(415, 'not_text', ''))
  )
  const [draft, setDraft] = useState<string | null>(null)
  const [base, setBase] = useState<{ text: string; etag: string } | null>(null)
  const applied = useRef<unknown>(null)
  const [picked, setPicked] = useState<File | null>(null)
  const chooser = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (text.kind === 'ready' && applied.current !== text.data) {
      applied.current = text.data
      const normal = text.data.text.replace(/\r\n/g, '\n')
      setBase({ text: normal, etag: text.data.etag })
      setDraft(normal)
      setEtag(text.data.etag)
      setSaving({ kind: 'idle' })
    }
  }, [text])
  const isDirty = base !== null && draft !== null && draft !== base.text
  useEffect(() => {
    dirty.current = isDirty
    return () => {
      dirty.current = false
    }
  }, [isDirty, dirty])

  function send(body: Blob, expected: string, after: (answer: SaveAnswer) => void): void {
    setSaving({ kind: 'saving', percent: 0 })
    const { done } = filesSave(where, body, expected, (sent, total) =>
      setSaving({ kind: 'saving', percent: Math.round((sent / Math.max(total, 1)) * 100) })
    )
    done.then(
      (answer) => {
        if (answer.etag) {
          setEtag(answer.etag)
        }
        setSaving({ kind: 'saved', version: answer.version })
        after(answer)
        changed()
      },
      (error: unknown) => setSaving(describe(error, t))
    )
  }
  function saveText(): void {
    if (draft === null || base === null) {
      return
    }
    const original = text.kind === 'ready' ? text.data.text : ''
    const lines = original.includes('\r\n') ? '\r\n' : '\n'
    send(
      new Blob([draft.replace(/\n/g, lines)], { type: 'text/plain;charset=utf-8' }),
      base.etag,
      (answer) => setBase({ text: draft, etag: answer.etag ?? base.etag })
    )
  }
  function saveCopy(): void {
    if (!picked) {
      return
    }
    const copy = picked
    send(copy, etag, () => {
      setPicked(null)
      setBase(null)
      applied.current = null
      reloadText()
    })
  }
  const editing = file.canEdit && file.text && text.kind === 'ready' && draft !== null

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-medium break-all">{file.name}</h2>
        <p className="text-sm text-muted-foreground">
          {[
            formatSize(file.size),
            file.canEdit
              ? ''
              : savingOff
                ? t('web.files.savingOff', 'Read only: saving is turned off on this computer')
                : t('web.files.readOnly', 'Read only')
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DownloadButton where={where} version="current" />
        <Button
          variant="outline"
          size="sm"
          aria-expanded={showVersions}
          onClick={() => setShowVersions(!showVersions)}
        >
          <HistoryIcon aria-hidden />
          {t('web.files.versions', 'Versions')}
        </Button>
        {file.canEdit ? (
          <>
            <input
              ref={chooser}
              type="file"
              className="sr-only"
              tabIndex={-1}
              aria-label={t('web.files.chooseCopy', 'Choose the changed copy')}
              onChange={(event) => {
                setPicked(event.target.files?.[0] ?? null)
                setSaving({ kind: 'idle' })
                event.target.value = ''
              }}
            />
            <Button variant="outline" size="sm" onClick={() => chooser.current?.click()}>
              <UploadIcon aria-hidden />
              {t('web.files.putBack', 'Put back a changed copy')}
            </Button>
          </>
        ) : null}
        <Button variant="ghost" size="sm" onClick={back}>
          {t('web.files.close', 'Close')}
        </Button>
      </div>
      {picked ? (
        <div className="space-y-2 rounded-xl border border-border p-4 text-sm">
          <p className="break-all">
            {picked.size > MAX_SAVE_BYTES
              ? t('web.files.tooLarge', '“{{name}}” is too large to save here (256 MB at most).', {
                  name: picked.name
                })
              : t(
                  'web.files.confirmCopy',
                  'Save “{{name}}” ({{size}}) as a new version of {{file}}? The current copy stays as an earlier version. The file keeps its name.',
                  {
                    name: picked.name,
                    size: formatSize(picked.size),
                    file: file.name
                  }
                )}
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={picked.size > MAX_SAVE_BYTES || saving.kind === 'saving'}
              onClick={saveCopy}
            >
              {t('web.files.saveVersion', 'Save as new version')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
              {t('web.files.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      ) : null}
      <SaveStatus
        saving={saving}
        reload={() => {
          applied.current = null
          reloadText()
        }}
      />
      {showVersions ? <Versions where={where} etag={etag} /> : null}
      {text.kind === 'loading' && file.text ? <Loading /> : null}
      {text.kind === 'error' && file.text ? (
        text.error.code === 'not_text' || text.error.code === 'too_large' ? (
          <p className="text-sm text-muted-foreground">
            {file.canEdit
              ? t(
                  'web.files.notShown',
                  'This file is not shown here. Download it, change it, and put the changed copy back.'
                )
              : t('web.files.notShownRead', 'This file is not shown here. Download it to read it.')}
          </p>
        ) : (
          <Failure error={text.error} retry={reloadText} />
        )
      ) : null}
      {!file.text ? (
        <p className="text-sm text-muted-foreground">
          {file.canEdit
            ? t(
                'web.files.notText',
                'This is not a text file. Download it, change it, and put the changed copy back.'
              )
            : t('web.files.notTextRead', 'This is not a text file. Download it to read it.')}
        </p>
      ) : null}
      {text.kind === 'ready' && draft !== null ? (
        <div className="space-y-2">
          <textarea
            aria-label={t('web.files.content', 'Content of {{name}}', { name: file.name })}
            className="min-h-[50vh] w-full resize-y rounded-xl border border-border bg-background p-3 font-mono text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            spellCheck={false}
            readOnly={!editing}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              setSaving({ kind: 'idle' })
            }}
          />
          {editing ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!isDirty || saving.kind === 'saving'} onClick={saveText}>
                {t('web.files.save', 'Save as new version')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!isDirty || saving.kind === 'saving'}
                onClick={() => setDraft(base?.text ?? '')}
              >
                {t('web.files.discard', 'Discard changes')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
