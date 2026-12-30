import { AccountsTabs } from './AccountsTabs'
import { useTranslate } from '@/i18n/use-translate'

// The Accounts page: a frame of tabs (tabs.ts: one entry per tab).
export function Accounts() {
  const t = useTranslate()
  return (
    <>
      {/* The original's page wrapper puts a one-pixel marker above the column (its top bar watches it); it is kept so every line sits where it did. */}
      <div aria-hidden className="h-px" />
      {/* The page's content column: 1200px at most, with the spec's gutters. */}
      <div className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-8">
        <div className="max-w-[720px]">
          <h1 className="text-display-md text-ink">
            {t('auto.web.accounts.Accounts.73cf383b20', 'Accounts')}
          </h1>
        </div>
        <div className="mt-4 max-w-[1200px]">
          <AccountsTabs />
        </div>
      </div>
    </>
  )
}
