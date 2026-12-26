import { useState } from 'react'
import { Loader2, LogIn } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { signInToLocalEntry, type LocalSignInResult } from './direct-entry-sign-in'
import { rememberLocalEntrySignIn } from './local-entry-profile'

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
    not_owner: t('web.crmSignIn.notOwner', 'This CRM account does not own this computer.'),
    owner_not_confirmed: t(
      'web.crmSignIn.ownerNotConfirmed',
      'This computer has no confirmed owner yet. Confirm your account on this computer, then sign in again.'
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
            {t('web.crmSignIn.description', 'Sign in to open Orca on this computer.')}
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
      </form>
    </div>
  )
}

/** The host has the CRM entry but cannot be reached or did not finish: never the pairing card, only this and a retry. */
export function WebCrmUnreachable({ onRetry }: { onRetry: () => void }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex min-h-full items-center justify-center bg-background px-4 py-6 text-foreground">
      <div
        role="alert"
        className="grid w-full max-w-[420px] gap-4 rounded-lg border border-border bg-card p-5 shadow-sm"
      >
        <p className="text-sm">
          {t('web.crmSignIn.cannotReach', 'Cannot reach the CRM. Try again.')}
        </p>
        <Button type="button" onClick={onRetry}>
          {t('web.crmSignIn.retry', 'Try again')}
        </Button>
      </div>
    </div>
  )
}
