import { useState } from 'react'
import { Loader2, LogIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { signInToLocalEntry, type LocalSignInResult } from './direct-entry-sign-in'
import type { EntryFailureReason } from './direct-entry'
import { rememberLocalEntrySignIn } from './local-entry-profile'
import { InstallAppLine } from '../install/WebAppInstall'
import { UNBRANDED_TEXT, runningNameText } from '../../../../shared/app-brand/app-brand'

type WebCrmSignInProps = {
  /** The sign-in worked; the host now gives this browser its own access. */
  onSignedIn: () => void
}

export function WebCrmSignIn({ onSignedIn }: WebCrmSignInProps): React.JSX.Element {
  const t = useTranslate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<Extract<LocalSignInResult, { ok: false }> | null>(null)

  const messages: Record<Extract<LocalSignInResult, { ok: false }>['code'], string> = {
    invalid_credentials: t(
      'web.crmSignIn.invalid',
      'Sign-in failed. Check your CRM details and try again.'
    ),
    not_owner: t(
      'web.crmSignIn.notOwner',
      'This computer belongs to another CRM account. Sign in with that account.'
    ),
    owner_unreadable: t(
      'web.crmSignIn.ownerUnreadable',
      'This computer’s owner record cannot be read, so nobody can sign in until it is repaired on this computer.'
    ),
    not_local: t(
      'web.crmSignIn.notLocal',
      'This computer has no owner yet. Open Orca on this computer itself and sign in there first.'
    ),
    not_set_up: t(
      'web.crmSignIn.notSetUp',
      'This computer has not been set up for an owner yet. Ask whoever manages it to set it up first.'
    ),
    too_many_attempts: t(
      'web.crmSignIn.tooMany',
      'Too many attempts. Wait {{seconds}} s before trying again.',
      { seconds: failure?.retryAfterSeconds ?? 60 }
    ),
    crm_unavailable: t('web.crmSignIn.unavailable', 'The CRM cannot be reached. Try again soon.'),
    failed: t('web.crmSignIn.failed', 'Sign-in did not work. Try again.')
  }

  const submit = async (): Promise<void> => {
    setBusy(true)
    setFailure(null)
    const result = await signInToLocalEntry(window.location, username.trim(), password)
    setBusy(false)
    if (result.ok) {
      setPassword('')
      rememberLocalEntrySignIn()
      onSignedIn()
    } else {
      setFailure(result)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-background px-4 py-6 text-foreground">
      <form
        className="grid w-full max-w-[420px] gap-4 rounded-lg border border-border bg-card p-5 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <div className="grid gap-1">
          <h1 className="text-base font-semibold">
            {t('web.crmSignIn.title', 'Sign in with your CRM account')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {runningNameText(
              t('web.crmSignIn.description', 'Sign in to open Orca on this computer.', UNBRANDED_TEXT)
            )}
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="orca-crm-username">
            {t('web.crmSignIn.username', 'Username or email')}
          </Label>
          <Input
            id="orca-crm-username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoFocus
            spellCheck={false}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="orca-crm-password">{t('web.crmSignIn.password', 'Password')}</Label>
          <Input
            id="orca-crm-password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
          />
        </div>
        {failure && (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {messages[failure.code]}
          </div>
        )}
        <Button type="submit" disabled={busy || !username.trim() || !password} className="gap-2">
          {busy ? (
            <Loader2 size={15} className="animate-spin" aria-hidden />
          ) : (
            <LogIn size={15} aria-hidden />
          )}
          {t('web.crmSignIn.submit', 'Sign in')}
        </Button>
        <InstallAppLine />
      </form>
    </div>
  )
}

/**
 * The host has the CRM entry but did not give this browser a connection: never the pairing card, only what is really wrong
 * (the CRM, the connection helper, too many tries, the server) and a retry. Without a known reason the sentence stays general.
 */
export function WebCrmUnreachable({
  onRetry,
  reason
}: {
  onRetry: () => void
  reason?: EntryFailureReason
}): React.JSX.Element {
  const t = useTranslate()
  const messages: Record<EntryFailureReason, string> = {
    crm_unavailable: t(
      'web.crmSignIn.crmUnreachable',
      'The CRM cannot be reached right now, so Orca cannot check your sign-in. Try again in a moment.'
    ),
    helper_needs_admin: t(
      'web.crmSignIn.helperNeedsAdmin',
      'The connection helper on this computer is refusing new browsers because another pairing link is unused and in the way. Use or remove that link, then try again.'
    ),
    helper_down: t(
      'web.crmSignIn.helperDown',
      'The connection helper on this computer is not running, so this browser cannot connect. Start it, then try again.'
    ),
    helper_unavailable: t(
      'web.crmSignIn.helperFailed',
      'The connection helper on this computer could not make a connection just now. Try again.'
    ),
    rate_limited: t(
      'web.crmSignIn.rateLimited',
      'Too many tries in a short time. Wait a minute, then try again.'
    ),
    busy: t('web.crmSignIn.busy', 'This Orca server is busy. Try again in a moment.'),
    server_unreachable: t(
      'web.crmSignIn.serverUnreachable',
      'The Orca server did not answer. Try again in a moment.'
    ),
    not_allowed: t(
      'web.crmSignIn.notAllowed',
      'Orca does not open on this address. Use the address the owner gave you, or ask the owner to add this one.'
    ),
    not_owner: t(
      'web.crmSignIn.notOwnerHere',
      'This CRM account is not the owner of this computer. Sign in with the owner account.'
    ),
    foreign_origin: t(
      'web.crmSignIn.foreignOrigin',
      'This page was opened from an address Orca does not accept. Open Orca from its own address.'
    ),
    owner_not_confirmed: t(
      'web.crmSignIn.ownerNotConfirmedHere',
      'This computer has no owner yet. Open Orca on this computer itself and sign in there first.'
    )
  }
  return (
    <div className="flex min-h-full items-center justify-center bg-background px-4 py-6 text-foreground">
      <div
        role="alert"
        className="grid w-full max-w-[420px] gap-4 rounded-lg border border-border bg-card p-5 shadow-sm"
      >
        <p className="text-sm">
          {reason
            ? messages[reason]
            : runningNameText(
                t('web.crmSignIn.cannotConnect', 'Orca could not connect. Try again.', UNBRANDED_TEXT)
              )}
        </p>
        <Button type="button" onClick={onRetry}>
          {t('web.crmSignIn.retry', 'Try again')}
        </Button>
      </div>
    </div>
  )
}
