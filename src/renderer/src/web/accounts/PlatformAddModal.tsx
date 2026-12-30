import { runWithFinally } from '@/lib/run-with-finally'
import { useEffect, useState } from 'react'
import { XIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import {
  PLATFORM_ADD_LIMITS,
  PLATFORM_CHOICES
} from '../../../../shared/accounts-tabs/platform-add'
import { PLATFORM_EDIT_LIMITS } from '../../../../shared/accounts-tabs/platform-edit'
import type { CodebaseRow } from '../../../../shared/accounts-tabs/codebase-accounts'
import type { EmailAccountRow } from '../../../../shared/accounts-tabs/email-accounts'
import { createPlatform, type PlatformAddForm } from './platform-edit-data'
import { loadEmailAccounts } from './email-data'
import { AuthenticatorFields, type AuthenticatorValue } from './AuthenticatorFields'
import { DescriptionField } from './DescriptionField'
import { PlatformPasswordBox } from './PlatformPassword'
import { descriptionBlocked } from '../../../../shared/accounts-tabs/account-description'
import { loadCodebases } from './codebases-data'
import { humanOnly, onHumanSubmit, refuseUntrusted } from './human-guard'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { useTranslate } from '@/i18n/use-translate'

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PlatformAddModal({
  open,
  onClose,
  onChanged,
  onCreated
}: {
  open: boolean
  onClose: () => void
  onChanged: () => void
  onCreated?: (id: string) => void
}) {
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="platform-add-about"
        data-platform-add
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        {open && <PlatformAddForms onClose={onClose} onChanged={onChanged} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  )
}

function PlatformAddForms({
  onClose,
  onChanged,
  onCreated
}: {
  onClose: () => void
  onChanged: () => void
  onCreated?: (id: string) => void
}) {
  const t = useTranslate()
  const [choice, setChoice] = useState<string>(PLATFORM_CHOICES[0])
  const [other, setOther] = useState('')
  const [name, setName] = useState('')
  const [accountType, setAccountType] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [contactName, setContactName] = useState('')
  const [note, setNote] = useState('')
  const [password, setPassword] = useState('')
  const [auth, setAuth] = useState<AuthenticatorValue>({ email: '', app: '', note: '' })
  const [picked, setPicked] = useState<string[]>([])
  const [emails, setEmails] = useState<EmailAccountRow[] | null>(null)
  const [codebases, setCodebases] = useState<CodebaseRow[] | null>(null)
  const [loadNote, setLoadNote] = useState<string | null>(null)
  const [working, setWorking] = useState(false)

  // The Email tab's list and the codebases, read once when the form opens (the pickers are only as good as those lists).
  useEffect(() => {
    let alive = true
    void loadEmailAccounts().then((a) => {
      if (!alive) return
      if (a.ok && a.connected) setEmails(a.accounts)
      else setLoadNote(a.ok ? (a.connected ? null : a.message) : a.message)
    })
    void loadCodebases().then((a) => {
      if (!alive) return
      if (a.ok && a.connected) setCodebases(a.codebases)
    })
    return () => {
      alive = false
    }
  }, [])

  const platform = choice === 'Other' ? other.trim() : choice
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const blocked = descriptionBlocked(note)

  const save = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          const form: PlatformAddForm = {
            platform,
            accountType: accountType.trim(),
            name: name.trim(),
            signInEmail: email,
            phone: phone.trim(),
            disabled: false,
            contactName: contactName.trim(),
            note: note.trim(),
            codebases: picked,
            authenticatorEmail: auth.email,
            authenticatorApp: auth.app,
            authenticatorNote: auth.note.trim(),
            password: password === '' ? null : password
          }
          const id = await createPlatform(form)
          // The password leaves the box the moment it is sent; it is not kept in this page after a save.
          setPassword('')
          if (id) onCreated?.(id)
          toast.success(t('auto.web.accounts.PlatformAddModal.bacc107c5a', 'Account added.'))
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
            {t('auto.web.accounts.PlatformAddModal.6f07f33c5e', 'Add an account')}
          </DialogTitle>
          <DialogDescription id="platform-add-about" className="mt-1">
            {t(
              'auto.web.accounts.PlatformAddModal.bcffa14af0',
              'A platform account (Vercel, Supabase, GitHub and the others), kept in the new database. A password you type here is stored encrypted and never shown again; only you, signed in, can reveal it, for a few seconds.'
            )}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={t('auto.web.accounts.PlatformAddModal.fb6769b456', 'Close the add form')}
            data-modal-close
          >
            <XIcon />
          </Button>
        </DialogClose>
      </header>
      <form
        {...humanOnly}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6"
        onSubmit={onHumanSubmit(() => {
          if (!working && platform && !blocked) void save()
        })}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-4">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.PlatformAddModal.efcad54dbd', 'Platform')}
            <select
              className={fieldClass}
              value={choice}
              onChange={(e) => setChoice(e.target.value)}
              aria-label={t('auto.web.accounts.PlatformAddModal.efcad54dbd', 'Platform')}
            >
              {PLATFORM_CHOICES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          {choice === 'Other' && (
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformAddModal.46365413f9', 'Which platform')}
              <Input
                className={fieldClass}
                value={other}
                maxLength={PLATFORM_EDIT_LIMITS.platform}
                onChange={(e) => setOther(e.target.value)}
              />
            </label>
          )}
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.PlatformAddModal.05d27346f4', 'Name')}
            <Input
              className={fieldClass}
              value={name}
              maxLength={PLATFORM_EDIT_LIMITS.name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.PlatformAddModal.94210f2880', 'Type (optional)')}
            <Input
              className={fieldClass}
              value={accountType}
              maxLength={PLATFORM_EDIT_LIMITS.accountType}
              onChange={(e) => setAccountType(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.PlatformAddModal.fc25ab05dc', 'Sign-in email')}
            <select
              className={fieldClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-label={t('auto.web.accounts.PlatformAddModal.fc25ab05dc', 'Sign-in email')}
            >
              <option value="">{t('auto.web.accounts.PlatformAddModal.f6b300554a', 'None')}</option>
              {(emails ?? []).map((a) => (
                <option key={a.id} value={a.address}>
                  {a.address}
                </option>
              ))}
            </select>
            {loadNote && <span className="text-caption text-body">{loadNote}</span>}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformAddModal.86a337a78e', 'Phone (optional)')}
              <Input
                className={fieldClass}
                value={phone}
                maxLength={PLATFORM_EDIT_LIMITS.phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformAddModal.aba78e6104', 'Contact name (optional)')}
              <Input
                className={fieldClass}
                value={contactName}
                maxLength={PLATFORM_ADD_LIMITS.contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </label>
          </div>
          <AuthenticatorFields value={auth} onChange={setAuth} emails={emails} />
          <fieldset className="flex flex-col gap-2 text-caption text-body">
            <legend className="mb-1">
              {t('auto.web.accounts.PlatformAddModal.a49c580644', 'Codebases it is connected to')}
            </legend>
            {codebases === null && (
              <span>
                {t('auto.web.accounts.PlatformAddModal.905d4f4f35', 'Loading the codebases…')}
              </span>
            )}
            {codebases !== null && codebases.length === 0 && (
              <span>{t('auto.web.accounts.PlatformAddModal.297b13b236', 'No codebases yet.')}</span>
            )}
            {(codebases ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-body-sm text-body-strong">
                <input
                  type="checkbox"
                  checked={picked.includes(c.id)}
                  onChange={() => toggle(c.id)}
                />
                {c.name}
              </label>
            ))}
          </fieldset>
          <DescriptionField
            label={t('auto.web.accounts.PlatformAddModal.4fed9c169a', 'Description (optional)')}
            value={note}
            onChange={setNote}
            max={PLATFORM_ADD_LIMITS.note}
          />
          <PlatformPasswordBox
            accountId={null}
            name="this account"
            initial="none"
            value={password}
            onChange={setPassword}
            onChanged={() => {}}
          />
        </div>
        <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap justify-end gap-2 border-t border-hairline pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('auto.web.accounts.PlatformAddModal.fb32e82837', 'Cancel')}
          </Button>
          <Button
            type="submit"
            disabled={working || !platform || blocked}
            onClick={refuseUntrusted}
          >
            {t('auto.web.accounts.PlatformAddModal.3c2931f19b', 'Add account')}
          </Button>
        </div>
      </form>
    </>
  )
}
