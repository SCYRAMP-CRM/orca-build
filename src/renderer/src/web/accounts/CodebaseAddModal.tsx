import { runWithFinally } from '@/lib/run-with-finally'
import { useState } from 'react'
import { XIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { CODEBASE_EDIT_LIMITS } from '../../../../shared/accounts-tabs/codebase-edit'
import { createCodebase } from './codebase-edit-data'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { useTranslate } from '@/i18n/use-translate'

// in afterwards. The name is required; everything else is optional.

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function CodebaseAddModal({
  onClose,
  onChanged
}: {
  onClose: () => void
  onChanged: () => void
}) {
  useBackToClose(true, onClose)
  const restore = useRestoreFocus(true)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="codebase-add-about"
        data-codebase-add
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        <CodebaseAddForms onClose={onClose} onChanged={onChanged} />
      </DialogContent>
    </Dialog>
  )
}

function CodebaseAddForms({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const t = useTranslate()
  const [name, setName] = useState('')
  const [repo, setRepo] = useState('')
  const [localPath, setLocalPath] = useState('')
  const [description, setDescription] = useState('')
  const [stack, setStack] = useState('')
  const [owner, setOwner] = useState('')
  const [working, setWorking] = useState(false)

  const save = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          await createCodebase({
            name: name.trim(),
            repoUrl: repo.trim() || null,
            localPath: localPath.trim(),
            description: description.trim() || null,
            stack: stack.trim(),
            ownerName: owner.trim(),
            retired: false,
            keepRepo: false,
            keepDescription: false
          })
          toast.success(t('auto.web.accounts.CodebaseAddModal.321bddab29', 'Codebase added.'))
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
          <DialogTitle className="text-title-md text-ink">
            {t('auto.web.accounts.CodebaseAddModal.b9b461f682', 'Add a codebase')}
          </DialogTitle>
          <DialogDescription id="codebase-add-about" className="mt-1">
            {t(
              'auto.web.accounts.CodebaseAddModal.2154080b75',
              'A new codebase kept in the new database. Its BE, FE, deployment and database tabs, links and environment variables are filled in afterwards.'
            )}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={t('auto.web.accounts.CodebaseAddModal.ff9402e8bb', 'Close the add form')}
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
            {t('auto.web.accounts.CodebaseAddModal.b050ac338c', 'Name')}
            <Input
              className={fieldClass}
              value={name}
              maxLength={CODEBASE_EDIT_LIMITS.name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseAddModal.c63fff2dc3', 'Repository address (optional)')}
            <Input
              className={fieldClass}
              type="url"
              value={repo}
              maxLength={CODEBASE_EDIT_LIMITS.repoUrl}
              onChange={(e) => setRepo(e.target.value)}
              placeholder={t('auto.web.accounts.CodebaseAddModal.b9edffbe54', 'https://…')}
              autoCapitalize="none"
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseAddModal.8acf2b9e03', 'Local folder (optional)')}
            <Input
              className={fieldClass}
              value={localPath}
              maxLength={CODEBASE_EDIT_LIMITS.localPath}
              onChange={(e) => setLocalPath(e.target.value)}
              spellCheck={false}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseAddModal.87fb312179', 'Description (optional)')}
            <textarea
              className="min-h-20 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 py-2 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring"
              value={description}
              maxLength={CODEBASE_EDIT_LIMITS.description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.CodebaseAddModal.ce40e5cd85', 'Stack (optional)')}
              <Input
                className={fieldClass}
                value={stack}
                maxLength={CODEBASE_EDIT_LIMITS.stack}
                onChange={(e) => setStack(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.CodebaseAddModal.953fac4d98', 'Owner (optional)')}
              <Input
                className={fieldClass}
                value={owner}
                maxLength={CODEBASE_EDIT_LIMITS.ownerName}
                onChange={(e) => setOwner(e.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap justify-end gap-2 border-t border-hairline pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('auto.web.accounts.CodebaseAddModal.cf295d8948', 'Cancel')}
          </Button>
          <Button type="submit" disabled={working || !name.trim()}>
            {t('auto.web.accounts.CodebaseAddModal.f2d61f2cac', 'Add codebase')}
          </Button>
        </div>
      </form>
    </>
  )
}
