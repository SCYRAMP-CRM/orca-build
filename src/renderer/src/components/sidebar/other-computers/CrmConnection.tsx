import React, { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { crmBrowserGateEnabled, useCrmBrowserProfile } from '@/web/routes/crm-profile-store'
import { disconnectChatNames } from '@/web/routes/web-chat-names-client'
import type { ChatNamesStatus } from '../../../../../shared/chat-names/chat-names-contract'
import { applyChatNamesStatus, useChatNamesStatus } from './chat-names-store'
import { CrmSignInForm } from './CrmSignInForm'
import {
  OPEN_CRM_CONNECTION_EVENT,
  localEntryExpected,
  useLocalEntryProfile
} from '@/web/direct-entry/local-entry-profile'

/** The CRM connection of the computer that runs this Orca: who it is connected to, sign-in, sign-out. */
function CrmConnectionPanel({
  status,
  signedInHere
}: {
  status: ChatNamesStatus
  /** This browser already signed in to the CRM at the host's own entry: no second form. */
  signedInHere: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const name = status.signIn?.name ?? null
  const when = status.lastSentAt ? new Date(status.lastSentAt).toLocaleString() : null
  const problems = {
    offline: t(
      'web.chatNames.offline',
      'The CRM cannot be reached. This is the saved copy; new changes are sent when it can.'
    ),
    'not-set-up': t('web.chatNames.notSetUp', 'The CRM does not keep chat names yet.'),
    disconnected: status.signIn
      ? t(
          'web.crmConnection.refusedSignInAgain',
          'The CRM no longer accepts this computer’s connection. Sign in again.'
        )
      : t(
          'web.chatNames.codeRefused',
          'The CRM no longer accepts this computer’s connection. Nothing is sent.'
        ),
    'other-computer': t(
      'web.chatNames.otherComputer',
      'This connection belongs to another computer. Disconnect, then sign in again.'
    ),
    refused: t('web.chatNames.refused', 'The CRM refused the list from this computer.')
  }
  const signOut = async (): Promise<void> => {
    setBusy(true)
    setSignOutFailed(false)
    try {
      const next = await disconnectChatNames()
      applyChatNamesStatus(next)
      setSignOutFailed(next.connected)
    } catch {
      setSignOutFailed(true)
    }
    setBusy(false)
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('web.crmConnection.title', 'CRM')}</DialogTitle>
        <DialogDescription>
          {status.connected
            ? t(
                'web.crmConnection.connectedIntro',
                'This computer sends its chat and Floor names to your CRM account, and lists your other computers’ chats under Devices. Names only, never chat text.'
              )
            : t(
                'web.crmConnection.intro',
                'Sign in to see your other computers’ chats under Devices. This computer then sends its chat and Floor names to your CRM account. Names only, never chat text.'
              )}
        </DialogDescription>
      </DialogHeader>
      {status.problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problems[status.problem]}
        </p>
      ) : null}
      {status.connected ? (
        <div className="space-y-2">
          <p data-crm-account="" className="text-sm">
            {name
              ? t('web.crmConnection.signedInAs', 'Signed in as {{name}}.', { name })
              : t('web.crmConnection.connected', 'This computer is connected.')}{' '}
            <span className="text-muted-foreground">
              {when
                ? t('web.chatNames.asOf', 'List as of {{when}}.', { when })
                : t('web.chatNames.notSentYet', 'Not sent yet.')}
            </span>
          </p>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void signOut()}>
            {name
              ? t('web.crmConnection.signOut', 'Sign out')
              : t('web.chatNames.disconnect', 'Disconnect this computer')}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t(
              'web.crmConnection.signOutRemoves',
              'Removes this computer’s names from your CRM account and stops sending.'
            )}
          </p>
          {signOutFailed ? (
            <p role="alert" className="text-sm text-destructive">
              {t(
                'web.crmConnection.signOutFailed',
                'Still connected: the CRM could not be reached to remove the names. Try again.'
              )}
            </p>
          ) : null}
        </div>
      ) : status.signIn ? null : (
        <p className="text-sm text-muted-foreground">
          {t(
            'web.crmConnection.afterRelease',
            'Signing in works here after the next Orca release. Nothing is sent.'
          )}
        </p>
      )}
      {status.connected && status.signIn && !name ? (
        <p className="text-sm text-muted-foreground">
          {t(
            'web.crmConnection.codeConnected',
            'Connected with a one-time code. Signing in to the same account keeps this connection; another account takes this computer over.'
          )}
        </p>
      ) : null}
      {status.signIn && !name && !signedInHere ? <CrmSignInForm /> : null}
    </>
  )
}

/** The line under the other devices that opens the CRM connection. */
export function CrmConnection(): React.JSX.Element | null {
  const t = useTranslate()
  const status = useChatNamesStatus()
  const [open, setOpen] = useState(false)
  // Signed in through this host's own CRM entry: the account button is the one place, and its menu opens this.
  const entryProfile = useLocalEntryProfile()
  // The Dev connector page has its own CRM sign-in and account button; this line would be a second one.
  const connectorProfile = useCrmBrowserProfile()
  const oneLogin =
    entryProfile !== null ||
    localEntryExpected() ||
    connectorProfile !== null ||
    crmBrowserGateEnabled()
  useEffect(() => {
    const show = (): void => setOpen(true)
    window.addEventListener(OPEN_CRM_CONNECTION_EVENT, show)
    return () => window.removeEventListener(OPEN_CRM_CONNECTION_EVENT, show)
  }, [])
  if (!status) {
    return null
  }
  const name = status.signIn?.name
  return (
    <>
      {oneLogin ? null : (
        <button
          type="button"
          data-crm-connection=""
          onClick={() => setOpen(true)}
          className="block min-h-10 w-full truncate px-3 py-2.5 text-left text-[12px] underline-offset-2 hover:underline pointer-coarse:min-h-11"
        >
          {!status.connected
            ? t('web.crmConnection.openSignIn', 'Sign in to CRM')
            : name
              ? t('web.crmConnection.openNamed', 'CRM: {{name}}', { name })
              : t('web.crmConnection.openConnected', 'CRM connection')}
        </button>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <CrmConnectionPanel status={status} signedInHere={oneLogin} />
        </DialogContent>
      </Dialog>
    </>
  )
}
