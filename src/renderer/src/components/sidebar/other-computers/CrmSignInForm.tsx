import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { signInToCrm } from '@/web/routes/web-chat-names-client'
import type { ChatNamesSignInFailure } from '../../../../../shared/chat-names/chat-names-contract'
import { applyChatNamesStatus } from './chat-names-store'

/** The CRM sign-in. The password leaves this page once, to this computer's own Orca, and is cleared. */
export function CrmSignInForm(): React.JSX.Element {
  const t = useTranslate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<ChatNamesSignInFailure | 'host' | null>(null)
  const [busy, setBusy] = useState(false)

  const signIn = async (): Promise<void> => {
    setBusy(true)
    setFailure(null)
    try {
      const answer = await signInToCrm(username.trim(), password)
      applyChatNamesStatus(answer.status)
      setFailure(answer.failure)
    } catch {
      setFailure('host')
    }
    setPassword('')
    setBusy(false)
  }
  const failures = {
    wrong: t('web.crmConnection.wrong', 'Sign-in failed. Check your CRM username and password.'),
    'not-allowed': t('web.crmConnection.notAllowed', 'This CRM account cannot be used here.'),
    'too-many': t(
      'web.crmConnection.tooMany',
      'The CRM is refusing more sign-in tries for now. Wait 15 minutes.'
    ),
    offline: t('web.crmConnection.offline', 'The CRM cannot be reached. Try again.'),
    'not-set-up': t('web.chatNames.notSetUp', 'The CRM does not keep chat names yet.'),
    'too-many-computers': t(
      'web.crmConnection.tooManyComputers',
      'Your CRM account has too many computers and unused codes. Remove one in the CRM.'
    ),
    'not-ready': t(
      'web.crmConnection.notReady',
      'Orca is still reading its chats. Try again in a moment.'
    ),
    host: t(
      'web.chatNames.hostUnreachable',
      'This browser cannot reach Orca on the computer. Open Orca first.'
    )
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        void signIn()
      }}
    >
      <Input
        value={username}
        onChange={(event) => setUsername(event.target.value)}
        aria-label={t('web.crmConnection.username', 'CRM username or email')}
        placeholder={t('web.crmConnection.username', 'CRM username or email')}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={256}
      />
      <Input
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        aria-label={t('web.crmConnection.password', 'CRM password')}
        placeholder={t('web.crmConnection.password', 'CRM password')}
        autoComplete="off"
        maxLength={1024}
      />
      <Button type="submit" disabled={busy || !username.trim() || !password}>
        {t('web.crmConnection.signIn', 'Sign in')}
      </Button>
      <p className="text-xs text-muted-foreground">
        {t(
          'web.crmConnection.kept',
          'Your password is not saved. This computer stays connected until you sign out.'
        )}
      </p>
      {failure ? (
        <p role="alert" className="text-sm text-destructive">
          {failures[failure]}
        </p>
      ) : null}
    </form>
  )
}
