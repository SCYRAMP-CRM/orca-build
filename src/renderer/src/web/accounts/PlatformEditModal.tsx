import { runWithFinally } from '@/lib/run-with-finally'
import { useEffect, useState } from 'react'
import { loadEmailAccounts } from './email-data'
import { AuthenticatorFields, type AuthenticatorValue } from './AuthenticatorFields'
import { DescriptionField } from './DescriptionField'
import { PlatformPasswordBox } from './PlatformPassword'
import { descriptionBlocked } from '../../../../shared/accounts-tabs/account-description'
import type { EmailAccountRow } from '../../../../shared/accounts-tabs/email-accounts'
import { BanIcon, XIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Switch } from './ui/switch'
import { PLATFORM_EDIT_LIMITS } from '../../../../shared/accounts-tabs/platform-edit'
import type { PlatformAccountRow } from '../../../../shared/accounts-tabs/platform-accounts'
import { disablePlatform, updatePlatform, type PlatformForm } from './platform-edit-data'
import { humanOnly, onHuman, onHumanSubmit, refuseUntrusted } from './human-guard'
import { useBackToClose, useRestoreFocus } from './modal-back'
import { useTranslate } from '@/i18n/use-translate'

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function PlatformEditModal({
  account,
  onClose,
  onChanged
}: {
  account: PlatformAccountRow | null
  onClose: () => void
  onChanged: () => void
}) {
  const open = account !== null
  useBackToClose(open, onClose)
  const restore = useRestoreFocus(open)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={restore.onCloseAutoFocus}
        onFocusOutside={(e) => e.preventDefault()}
        aria-describedby="platform-edit-about"
        data-platform-edit
        className="inset-0 m-0 flex h-auto w-auto max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:inset-4 sm:rounded-xl sm:border"
      >
        {account && (
          <PlatformForms
            key={account.id}
            account={account}
            onClose={onClose}
            onChanged={onChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function PlatformForms({
  account,
  onClose,
  onChanged
}: {
  account: PlatformAccountRow
  onClose: () => void
  onChanged: () => void
}) {
  const t = useTranslate()
  const [platform, setPlatform] = useState(account.platform)
  const [accountType, setAccountType] = useState(account.accountType ?? '')
  const [name, setName] = useState(account.name ?? '')
  const [email, setEmail] = useState(account.signInEmail ?? '')
  const [phone, setPhone] = useState(account.phone ?? '')
  const [disabled, setDisabled] = useState(account.disabled)
  const [note, setNote] = useState(account.description ?? '')
  const noteHidden = account.descriptionHidden
  const noteChanged = !noteHidden && note.trim() !== (account.description ?? '')
  const blocked = !noteHidden && descriptionBlocked(note)
  const [auth, setAuth] = useState<AuthenticatorValue>({
    email: account.authenticatorEmail ?? '',
    app: account.authenticatorApp ?? '',
    note: account.authenticatorNote ?? ''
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
  const [working, setWorking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [password, setPassword] = useState('')

  const form = (): PlatformForm => ({
    platform: platform.trim(),
    accountType: accountType.trim(),
    name: name.trim(),
    signInEmail: email.trim(),
    phone: phone.trim(),
    disabled,
    ...(noteChanged ? { note: note.trim() } : {}),
    authenticatorEmail: auth.email,
    authenticatorApp: auth.app,
    authenticatorNote: auth.note.trim(),
    password: password === '' ? null : password
  })

  const save = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          await updatePlatform(account.id, form())
          // The password leaves the box the moment it is sent; it is not kept in this page after a save.
          setPassword('')
          toast.success(t('auto.web.accounts.PlatformEditModal.5320e81d50', 'Account saved.'))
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

  const disable = async () => {
    setWorking(true)
    return runWithFinally(
      async () => {
        try {
          await disablePlatform(account.id)
          toast.success(t('auto.web.accounts.PlatformEditModal.2a6d67ad61', 'Account disabled.'))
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
            {t('auto.web.accounts.PlatformEditModal.94862b6945', 'Edit the account')}
          </DialogTitle>
          <DialogDescription id="platform-edit-about" className="mt-1">
            {t(
              'auto.web.accounts.PlatformEditModal.c3c74396a1',
              'Change what this account holds. Disabling takes it off the list; nothing is lost, and "Show disabled" lists it again, with Enable.'
            )}
          </DialogDescription>
        </div>
        <DialogClose asChild>
          <Button
            type="button"
            variant="secondary"
            size="icon"
            aria-label={t(
              'auto.web.accounts.PlatformEditModal.cdf1a93fef',
              'Close the account editor'
            )}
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
          <AuthenticatorFields value={auth} onChange={setAuth} emails={emailList} />
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformEditModal.735e329b6d', 'Platform')}
              <Input
                className={fieldClass}
                value={platform}
                maxLength={PLATFORM_EDIT_LIMITS.platform}
                onChange={(e) => setPlatform(e.target.value)}
                required
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformEditModal.949a6fad4c', 'Account type (optional)')}
              <Input
                className={fieldClass}
                value={accountType}
                maxLength={PLATFORM_EDIT_LIMITS.accountType}
                onChange={(e) => setAccountType(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformEditModal.e209e412cf', 'Name (optional)')}
              <Input
                className={fieldClass}
                value={name}
                maxLength={PLATFORM_EDIT_LIMITS.name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body">
              {t('auto.web.accounts.PlatformEditModal.2bbc2ccaca', 'Sign-in email (optional)')}
              <Input
                className={fieldClass}
                type="email"
                value={email}
                maxLength={PLATFORM_EDIT_LIMITS.signInEmail}
                onChange={(e) => setEmail(e.target.value)}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label className="flex flex-col gap-1 text-caption text-body sm:col-span-2">
              {t('auto.web.accounts.PlatformEditModal.ea9a75dcba', 'Phone (optional)')}
              <Input
                className={fieldClass}
                type="tel"
                value={phone}
                maxLength={PLATFORM_EDIT_LIMITS.phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="off"
              />
            </label>
          </div>
          <DescriptionField
            label={t('auto.web.accounts.PlatformEditModal.2d1a669559', 'Description (optional)')}
            value={note}
            onChange={setNote}
            max={PLATFORM_EDIT_LIMITS.note}
            hiddenMessage={
              noteHidden
                ? 'The description is not shown: it looked like a password or a key. It is kept as it is when you save.'
                : null
            }
          />
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p id="platform-disabled-h" className="text-body-sm font-medium text-ink">
                {t('auto.web.accounts.PlatformEditModal.9acdbd4ba7', 'Switched off')}
              </p>
              <p className="text-caption text-body">
                {t(
                  'auto.web.accounts.PlatformEditModal.a66c543b97',
                  'Switched off and disabled are the same thing: the account leaves the list unless "Show disabled" is on.'
                )}
              </p>
            </div>
            <Switch
              aria-labelledby="platform-disabled-h"
              checked={disabled}
              onCheckedChange={setDisabled}
            />
          </div>
          <PlatformPasswordBox
            accountId={account.id}
            name={account.name ?? account.platformName}
            initial={account.passwordState}
            value={password}
            onChange={setPassword}
            onChanged={onChanged}
          />
        </div>
        <div className="mx-auto mt-6 flex max-w-[640px] flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          <div>
            {asking ? (
              <div
                role="group"
                aria-label={t(
                  'auto.web.accounts.PlatformEditModal.450ff3d672',
                  'Disable this account?'
                )}
                className="flex flex-wrap items-center gap-2 text-body-sm text-body-strong"
              >
                <span>
                  {t('auto.web.accounts.PlatformEditModal.8d4fb74978', 'Disable')}
                  {account.platform}
                  {t(
                    'auto.web.accounts.PlatformEditModal.6742f5191d',
                    '? You can enable it again.'
                  )}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={working}
                  onClick={onHuman(() => void disable())}
                >
                  {t('auto.web.accounts.PlatformEditModal.86e9608313', 'Yes, disable')}
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
                  {t('auto.web.accounts.PlatformEditModal.99f3814472', 'Keep it')}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label={t(
                  'auto.web.accounts.PlatformEditModal.59c5cd10ed',
                  'Disable the {{value0}} account',
                  { value0: account.platform }
                )}
                onClick={() => setAsking(true)}
              >
                <BanIcon aria-hidden />
                {t('auto.web.accounts.PlatformEditModal.8d4fb74978', 'Disable')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('auto.web.accounts.PlatformEditModal.c9d2a5b9ad', 'Cancel')}
            </Button>
            <Button
              type="submit"
              disabled={working || !platform.trim() || blocked}
              onClick={refuseUntrusted}
            >
              {t('auto.web.accounts.PlatformEditModal.6e371516ee', 'Save changes')}
            </Button>
          </div>
        </div>
      </form>
    </>
  )
}
