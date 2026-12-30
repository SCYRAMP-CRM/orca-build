import { useSearchParams } from './nav'
import { AccountsRoot } from './AccountsRoot'
import { AccountsRoute } from './AccountsRoute'
import { AccountsSettings } from './AccountsSettings'
import { AccountsSetup } from './AccountsSetup'
import { useAccountsStatus } from './AccountsStatus'
import { GiftAddressContext, GiftsOnContext } from './gifts-context'
import { Notice } from './ui/notice'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'
import { UnplugIcon } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

/**
 * The page itself, as Orca's route shell draws it: who this is, then the first-use screen the owner is at, or the page of tabs. Page settings are at ?settings=pages.
 */
export default function AccountsPage({ signIn }: { signIn?: () => React.JSX.Element }) {
  const t = useTranslate()
  const { data, reload } = useAccountsStatus()
  const [params] = useSearchParams()
  if (data.kind === 'signed-out' && signIn) return signIn()
  return (
    <AccountsRoot>
      {data.kind === 'loading' && (
        <Skeleton
          role="status"
          aria-label={t('auto.web.accounts.AccountsPage.c91b7a2295', 'Loading Accounts')}
          className="mx-4 mt-8 h-40 rounded-lg sm:mx-6"
        />
      )}
      {(data.kind === 'not-owner' || data.kind === 'signed-out') && (
        <Notice
          icon={UnplugIcon}
          tone="error"
          title={t('auto.web.accounts.AccountsPage.b1650beee5', 'Only for the owner')}
          detail="The accounts are for the owner of this app."
          className="mt-8"
        />
      )}
      {data.kind === 'off' && (
        <Notice
          icon={UnplugIcon}
          title={t('auto.web.accounts.AccountsPage.92fb527d2c', 'Accounts is not on this computer')}
          detail="This app has no accounts page yet: it needs a newer build on the main PC."
          className="mt-8"
        />
      )}
      {data.kind === 'down' && (
        <Notice
          icon={UnplugIcon}
          tone="error"
          title={t('auto.web.accounts.AccountsPage.3d4c2a1b44', "Can't reach the main PC")}
          detail={data.message}
          className="mt-8"
        >
          <Button variant="secondary" onClick={reload}>
            {t('auto.web.accounts.AccountsPage.9d486bf8b0', 'Try again')}
          </Button>
        </Notice>
      )}
      {data.kind === 'owner' && data.status.state !== 'ready' && (
        <AccountsSetup status={data.status} reload={reload} />
      )}
      {data.kind === 'owner' &&
        data.status.state === 'ready' &&
        params.get('settings') === 'pages' && <AccountsSettings onForgotten={reload} />}
      {data.kind === 'owner' &&
        data.status.state === 'ready' &&
        params.get('settings') !== 'pages' && (
          <GiftsOnContext value={data.status.giftsOn === true}>
            <GiftAddressContext value={data.status.giftAddress ?? null}>
              <AccountsRoute />
            </GiftAddressContext>
          </GiftsOnContext>
        )}
    </AccountsRoot>
  )
}
