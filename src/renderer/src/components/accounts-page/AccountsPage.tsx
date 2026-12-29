import { useState } from 'react'
import { XIcon } from 'lucide-react'
import { useMobilePageEscape } from '@/components/mobile/use-mobile-page-escape'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import { AccountsDatabases } from './AccountsDatabases'
import { AccountsList } from './AccountsList'

type Tab = 'email' | 'platforms' | 'codebases' | 'databases'

/** The owner's accounts, opened from the left sidebar. It only reads. */
export default function AccountsPage(): React.JSX.Element {
  const t = useTranslate()
  const close = useAppStore((s) => s.closeAccountsPage)
  const [tab, setTab] = useState<Tab>('email')
  useMobilePageEscape(close)

  const tabs: [Tab, string][] = [
    ['email', t('accountsPage.email', 'Email')],
    ['platforms', t('accountsPage.title', 'Accounts')],
    ['codebases', t('accountsPage.codebases', 'Codebases')],
    ['databases', t('accountsPage.databases', 'Databases')]
  ]

  return (
    <div
      data-accounts-page=""
      className="h-full min-h-0 flex-1 overflow-y-auto bg-card text-card-foreground scrollbar-sleek"
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-6 sm:px-8">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="text-lg font-semibold">{t('accountsPage.title', 'Accounts')}</h1>
            <p className="text-sm text-muted-foreground">
              {t(
                'accountsPage.intro',
                'Your email accounts, platform accounts, codebases and databases. Passwords are never shown here, and nothing can be changed.'
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t('accountsPage.close', 'Close Accounts')}
            onClick={close}
          >
            <XIcon aria-hidden />
          </Button>
        </header>
        <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
          <TabsList className="max-w-full justify-start overflow-x-auto">
            {tabs.map(([value, label]) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map(([value]) => (
            <TabsContent key={value} value={value} className="pt-2">
              {value === 'databases' ? <AccountsDatabases /> : <AccountsList tab={value} />}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  )
}
