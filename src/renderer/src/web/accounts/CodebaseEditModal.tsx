import { runWithFinally } from '@/lib/run-with-finally'
import { useState } from 'react'
import { XIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Switch } from './ui/switch'
import { CODEBASE_EDIT_LIMITS } from '../../../../shared/accounts-tabs/codebase-edit'
import type { CodebaseRow } from '../../../../shared/accounts-tabs/codebase-accounts'
import { updateCodebase, type CodebaseForm } from './codebase-edit-data'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { useTranslate } from '@/i18n/use-translate'

// Codebase details slice: edit one codebase's details (name, repository address, local folder, description, stack, owner, retired). Saved to the Server's own route;
// a copied codebase is editable too (the copy then leaves it alone). The environment variables and the BE/FE/deployment/database notes have their own tabs.
// Nothing is stored in this browser.

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function CodebaseEditModal({
  codebase,
  onClose,
  onChanged
}: {
  codebase: CodebaseRow | null
  onClose: () => void
  onChanged: () => void
}) {
  const open = codebase !== null
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="codebase-edit-about"
        data-codebase-edit
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        {codebase && (
          <CodebaseForms
            key={codebase.id}
            codebase={codebase}
            onClose={onClose}
            onChanged={onChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function CodebaseForms({
  codebase,
  onClose,
  onChanged
}: {
  codebase: CodebaseRow
  onClose: () => void
  onChanged: () => void
}) {
  const t = useTranslate()
  const [name, setName] = useState(codebase.name)
  const [repo, setRepo] = useState(codebase.repoHidden ? '' : (codebase.repoUrl ?? ''))
  const [localPath, setLocalPath] = useState(codebase.localPath ?? '')
  const [description, setDescription] = useState(codebase.noteHidden ? '' : (codebase.note ?? ''))
  const [stack, setStack] = useState(codebase.stack ?? '')
  const [owner, setOwner] = useState(codebase.owner ?? '')
  const [retired, setRetired] = useState(codebase.retired)
  const [working, setWorking] = useState(false)
  const keepRepo = codebase.repoHidden && repo === ''
  const keepDescription = codebase.noteHidden && description === ''

  const save = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          const form: CodebaseForm = {
            name: name.trim(),
            repoUrl: keepRepo ? null : repo.trim(),
            localPath: localPath.trim(),
            description: keepDescription ? null : description.trim(),
            stack: stack.trim(),
            ownerName: owner.trim(),
            retired,
            keepRepo,
            keepDescription
          }
          await updateCodebase(codebase.id, form)
          toast.success(t('auto.web.accounts.CodebaseEditModal.1505adb663', 'Codebase saved.'))
          onChanged()
          onClose()
        } catch (e) {
          toast.error(message(e))
        }
      },
      () => {
        setWorking(false)
      }
    )
  }

  return (
    <>
      <header className="flex shrink-0 items-start gap-3 border-b border-hairline px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-title-md text-ink [overflow-wrap:anywhere]">
            {t('auto.web.accounts.CodebaseEditModal.67c8c2a0e9', 'Edit the codebase')}
          </DialogTitle>
          <DialogDescription id="codebase-edit-about" className="mt-1">
            {t(
              'auto.web.accounts.CodebaseEditModal.b8f427cf74',
              'The details of this codebase. Its environment variables and its BE, FE, deployment and database notes are in the tabs below.'
            )}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={t(
              'auto.web.accounts.CodebaseEditModal.2c648bf388',
              'Close the codebase editor'
            )}
            data-modal-close
          >
            <XIcon />
          </Button>
        </DialogClose>
      </header>
      <form
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (!working) void save()
        }}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-4">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseEditModal.7826de8b9e', 'Name')}
            <Input
              className={fieldClass}
              value={name}
              maxLength={CODEBASE_EDIT_LIMITS.name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseEditModal.037ddb2446', 'Repository address (optional)')}
            {codebase.repoHidden
              ? t(
                  'auto.web.accounts.CodebaseEditModal.e27526f668',
                  '(kept as it is unless you type one)'
                )
              : ''}
            <Input
              className={fieldClass}
              type="url"
              value={repo}
              maxLength={CODEBASE_EDIT_LIMITS.repoUrl}
              onChange={(e) => setRepo(e.target.value)}
              placeholder={t('auto.web.accounts.CodebaseEditModal.0baaa0bdb7', 'https://…')}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseEditModal.9068e36fc5', 'Local folder (optional)')}
            <Input
              className={fieldClass}
              value={localPath}
              maxLength={CODEBASE_EDIT_LIMITS.localPath}
              onChange={(e) => setLocalPath(e.target.value)}
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseEditModal.6de7957732', 'Description (optional)')}
            {codebase.noteHidden
              ? t(
                  'auto.web.accounts.CodebaseEditModal.e27526f668',
                  '(kept as it is unless you type one)'
                )
              : ''}
            <textarea
              className="min-h-20 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 py-2 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring"
              value={description}
              maxLength={CODEBASE_EDIT_LIMITS.description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.CodebaseEditModal.3b17121687', 'Stack (optional)')}
              <Input
                className={fieldClass}
                value={stack}
                maxLength={CODEBASE_EDIT_LIMITS.stack}
                onChange={(e) => setStack(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.CodebaseEditModal.a8a706c2a5', 'Owner (optional)')}
              <Input
                className={fieldClass}
                value={owner}
                maxLength={CODEBASE_EDIT_LIMITS.ownerName}
                onChange={(e) => setOwner(e.target.value)}
              />
            </label>
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p id="codebase-retired-h" className="text-body-sm font-medium text-ink">
                {t('auto.web.accounts.CodebaseEditModal.55c89dba1e', 'Retired')}
              </p>
              <p className="text-caption text-body">
                {t(
                  'auto.web.accounts.CodebaseEditModal.b76f0160e5',
                  'A retired codebase stays in the list, marked.'
                )}
              </p>
            </div>
            <Switch
              aria-labelledby="codebase-retired-h"
              checked={retired}
              onCheckedChange={setRetired}
            />
          </div>
        </div>
        <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap justify-end gap-2 border-t border-hairline pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('auto.web.accounts.CodebaseEditModal.6e91b09fd3', 'Cancel')}
          </Button>
          <Button type="submit" disabled={working || !name.trim()}>
            {t('auto.web.accounts.CodebaseEditModal.06aed9f829', 'Save changes')}
          </Button>
        </div>
      </form>
    </>
  )
}
