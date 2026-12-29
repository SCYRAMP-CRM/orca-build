import { useEffect, useState } from 'react'
import { BanIcon, CopyIcon, EyeIcon, EyeOffIcon, LockIcon, XIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Switch } from './ui/switch'
import { cn } from './class-names'
import { EMAIL_EDIT_LIMITS } from '../../../../shared/accounts-tabs/email-edit'
import type { EmailAccountRow } from '../../../../shared/accounts-tabs/email-accounts'
import {
  createEmail,
  disableEmail,
  loadEmailAccounts,
  revealEmailPassword,
  updateEmail,
  type EmailForm
} from './email-data'
import { humanOnly, onHuman, onHumanSubmit, refuseUntrusted } from './human-guard'
import { AuthenticatorFields } from './AuthenticatorFields'
import { DescriptionField } from './DescriptionField'
import { descriptionBlocked } from '../../../../shared/accounts-tabs/account-description'
import { useBackToClose, useRestoreFocus } from './modal-back'

export const REVEAL_SECONDS = 8

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function EmailModal({
  mode,
  account,
  onClose,
  onChanged
}: {
  mode: 'add' | 'edit'
  account: EmailAccountRow | null
  onClose: () => void
  onChanged: () => void
}) {
  const open = mode === 'add' || account !== null
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  // The form is set up for each opening (key: the account, or the word "new").
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="email-modal-about"
        data-email-modal
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        {open && (
          <EmailForms
            key={account?.id ?? 'new'}
            mode={mode}
            account={account}
            onClose={onClose}
            onChanged={onChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EmailForms({
  mode,
  account,
  onClose,
  onChanged
}: {
  mode: 'add' | 'edit'
  account: EmailAccountRow | null
  onClose: () => void
  onChanged: () => void
}) {
  const [address, setAddress] = useState(account?.address ?? '')
  const [recovery, setRecovery] = useState(account?.recoveryEmail ?? '')
  const [phone, setPhone] = useState(account?.phone ?? '')
  const [note, setNote] = useState(account?.note ?? '')
  const [auth, setAuth] = useState({
    email: account?.authenticatorEmail ?? '',
    app: account?.authenticatorApp ?? '',
    note: account?.authenticatorNote ?? ''
  })
  const [emailList, setEmailList] = useState<EmailAccountRow[] | null>(null)
  useEffect(() => {
    let alive = true
    void loadEmailAccounts().then((a) => {
      if (alive && a.ok && a.connected) setEmailList(a.accounts)
    })
    return () => {
      alive = false
    }
  }, [])
  const [disabled, setDisabled] = useState(account?.disabled ?? false)
  const [password, setPassword] = useState('')
  const [working, setWorking] = useState(false)
  // The revealed password: kept in this form's state only, for REVEAL_SECONDS; the modal closing (or the timer) clears it.
  const [shown, setShown] = useState<string | null>(null)
  const [revealing, setRevealing] = useState(false)
  useEffect(() => {
    if (shown === null) return
    const t = setTimeout(() => setShown(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(t)
  }, [shown])
  const reveal = async () => {
    if (!account) return
    setRevealing(true)
    try {
      setShown(await revealEmailPassword(account.id))
    } catch (e) {
      toast.error(message(e))
    } finally {
      setRevealing(false)
    }
  }
  const copyShown = async () => {
    if (shown === null) return
    try {
      await navigator.clipboard.writeText(shown)
      toast.success('Password copied.')
    } catch {
      toast.error("The copy didn't work here. Select the password and copy it.")
    }
  }
  const [asking, setAsking] = useState(false)
  const noteHidden = account?.noteHidden === true
  const blocked = !noteHidden && descriptionBlocked(note)
  const stored = account?.hasPassword === true

  const form = (): EmailForm => ({
    address: address.trim(),
    recoveryEmail: recovery.trim(),
    phone: phone.trim(),
    note: noteHidden ? '' : note.trim(),
    disabled,
    password: password === '' ? null : password,
    keepNote: noteHidden,
    authenticatorEmail: auth.email,
    authenticatorApp: auth.app,
    authenticatorNote: auth.note.trim()
  })

  const save = async () => {
    setWorking(true)
    try {
      if (mode === 'add') await createEmail(form())
      else if (account) await updateEmail(account.id, form())
      // The password leaves the field the moment it is sent; it is not kept in this page after a save.
      setPassword('')
      toast.success(mode === 'add' ? 'Email account added.' : 'Email account saved.')
      onChanged()
      onClose()
    } catch (e) {
      toast.error(message(e))
    } finally {
      setWorking(false)
    }
  }

  const disable = async () => {
    if (!account) return
    setWorking(true)
    try {
      await disableEmail(account.id)
      toast.success('Email account disabled.')
      onChanged()
      onClose()
    } catch (e) {
      toast.error(message(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <>
      <header className="flex shrink-0 items-start gap-3 border-b border-hairline px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <DialogTitle className="text-title-md text-ink [overflow-wrap:anywhere]">
            {mode === 'add' ? 'Add an email account' : account?.address}
          </DialogTitle>
          <DialogDescription id="email-modal-about" className="mt-1">
            {mode === 'add'
              ? 'A new account kept in the new database. Disabling one keeps it out of the list; nothing is lost, and Enable brings it back.'
              : 'Change what this account holds. Disabling takes it off the list; "Show disabled" lists it again, with Enable.'}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label="Close the email account"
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
          if (!working && !blocked) void save()
        })}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-4">
          <label className="flex flex-col gap-1 text-caption text-body">
            Address
            <Input
              className={fieldClass}
              type="email"
              value={address}
              maxLength={EMAIL_EDIT_LIMITS.address}
              onChange={(e) => setAddress(e.target.value)}
              required
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              placeholder="name@example.com"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-caption text-body">
              Recovery email (optional)
              <Input
                className={fieldClass}
                type="email"
                value={recovery}
                maxLength={EMAIL_EDIT_LIMITS.recovery}
                onChange={(e) => setRecovery(e.target.value)}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              Phone (optional)
              <Input
                className={fieldClass}
                type="tel"
                value={phone}
                maxLength={EMAIL_EDIT_LIMITS.phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="off"
              />
            </label>
          </div>
          <DescriptionField
            label="Note (optional)"
            value={note}
            onChange={setNote}
            max={EMAIL_EDIT_LIMITS.note}
            hiddenMessage={
              noteHidden
                ? 'The note is not shown: it looked like a secret. It is kept as it is when you save.'
                : null
            }
          />
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p id="email-disabled-h" className="text-body-sm font-medium text-ink">
                Switched off
              </p>
              <p className="text-caption text-body">
                Switched off and disabled are the same thing: the account leaves the list unless
                "Show disabled" is on.
              </p>
            </div>
            <Switch
              aria-labelledby="email-disabled-h"
              checked={disabled}
              onCheckedChange={setDisabled}
            />
          </div>
          <AuthenticatorFields value={auth} onChange={setAuth} emails={emailList} />
          <label className="flex flex-col gap-1 text-caption text-body">
            <span className="inline-flex items-center gap-1.5">
              <LockIcon aria-hidden className="size-3.5" />
              Password (write only)
            </span>
            <Input
              data-email-password
              data-private=""
              className={cn(fieldClass)}
              type="password"
              value={password}
              maxLength={EMAIL_EDIT_LIMITS.password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              spellCheck={false}
              placeholder={
                stored
                  ? 'A password is stored (not shown). Type a new one to replace it.'
                  : 'Type the password'
              }
            />
          </label>
          {mode === 'edit' && stored && (
            <div className="flex flex-col gap-2" data-reveal>
              {shown === null ? (
                <div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={revealing}
                    onClick={onHuman(() => void reveal())}
                  >
                    <EyeIcon aria-hidden />
                    Reveal password
                  </Button>
                </div>
              ) : (
                <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-2">
                  <span
                    data-private=""
                    className="font-mono text-code-sm break-all text-body-strong"
                  >
                    {shown}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onHuman(() => void copyShown())}
                  >
                    <CopyIcon aria-hidden />
                    Copy
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShown(null)}>
                    <EyeOffIcon aria-hidden />
                    Hide
                  </Button>
                  <span className="text-caption text-body">Hides in {REVEAL_SECONDS} seconds.</span>
                </div>
              )}
            </div>
          )}
          <p className="text-caption text-body">
            The password is sent once, stored encrypted, and never shown again. Leave it empty to
            keep the stored one.
          </p>
        </div>

        <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <div>
            {mode === 'edit' &&
              (asking ? (
                <div
                  role="group"
                  aria-label="Disable this email account?"
                  className="flex flex-wrap items-center gap-2 text-body-sm text-body-strong"
                >
                  <span>Disable {account?.address}? You can enable it again.</span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={working}
                    onClick={onHuman(() => void disable())}
                  >
                    Yes, disable
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
                    Keep it
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={`Disable ${account?.address ?? 'this account'}`}
                  onClick={() => setAsking(true)}
                >
                  <BanIcon aria-hidden />
                  Disable
                </Button>
              ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={working || !address.trim() || blocked}
              onClick={refuseUntrusted}
            >
              {mode === 'add' ? 'Add account' : 'Save changes'}
            </Button>
          </div>
        </div>
      </form>
    </>
  )
}
