import { Suspense, useRef, type KeyboardEvent } from 'react'
import { useSearchParams } from './nav'
import { ErrorBoundary } from './ui/error-boundary'
import { Button } from './ui/button'
import { Skeleton } from './ui/skeleton'
import { cn } from './class-names'
import { tabAfterKey, tabFromParam } from '../../../../shared/accounts-tabs/accounts-tabs'
import { ACCOUNT_TABS } from './tabs'
import { useTranslate } from '@/i18n/use-translate'

// row that scrolls sideways on a narrow screen (more tabs will come), arrow keys move along it, and only the open tab's panel is mounted (it loads the first time it is opened). The look is the
// app's underline tabs (src/components/tabs.tsx).

const tabDomId = (id: string) => `accounts-tab-${id}`
const panelDomId = (id: string) => `accounts-panel-${id}`

export function AccountsTabs() {
  const t = useTranslate()
  const [params, setParams] = useSearchParams()
  const strip = useRef<HTMLDivElement>(null)
  const ids = ACCOUNT_TABS.map((item) => item.id)
  const active = tabFromParam(ids, params.get('tab'))
  const tab = ACCOUNT_TABS.find((item) => item.id === active) ?? ACCOUNT_TABS[0]

  const select = (id: string) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p)
        // The default tab keeps the address plain.
        if (id === ids[0]) q.delete('tab')
        else q.set('tab', id)
        return q
      },
      { replace: true }
    )

  const keys = (e: KeyboardEvent) => {
    const next = tabAfterKey(ids, active, e.key)
    if (next === null) return
    e.preventDefault()
    select(next)
    strip.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }

  return (
    <div>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div
          ref={strip}
          role="tablist"
          aria-label={t('auto.web.accounts.AccountsTabs.61660f4e11', 'Accounts')}
          aria-orientation="horizontal"
          onKeyDown={keys}
          className="flex min-w-max gap-5 border-b border-hairline"
        >
          {ACCOUNT_TABS.map((item) => {
            const on = item.id === active
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={tabDomId(item.id)}
                data-tab={item.id}
                aria-selected={on}
                aria-controls={panelDomId(item.id)}
                tabIndex={on ? 0 : -1}
                onClick={() => select(item.id)}
                className={cn(
                  'focus-inset relative inline-flex h-11 items-center gap-2 text-nav sm:h-10',
                  on ? 'font-semibold text-ink' : 'text-body'
                )}
              >
                <item.icon aria-hidden className="size-4 shrink-0" />
                {item.label}
                {on && (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-ink"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>
      <p className="mt-3 max-w-[64ch] text-body-sm text-body">{tab.blurb}</p>
      <div
        id={panelDomId(tab.id)}
        role="tabpanel"
        aria-labelledby={tabDomId(tab.id)}
        tabIndex={-1}
        className="pt-4 outline-none"
      >
        <ErrorBoundary
          key={tab.id}
          fallback={(error, reset) => (
            <div role="alert" className="flex flex-col items-start gap-2">
              <p className="text-body-sm text-error">
                {tab.label} {t('auto.web.accounts.AccountsTabs.61243203b9', 'could not be shown:')}
                {error.message ||
                  t('auto.web.accounts.AccountsTabs.502a1584ab', 'something went wrong')}
                .
              </p>
              <Button variant="secondary" size="sm" onClick={reset}>
                {t('auto.web.accounts.AccountsTabs.102bbfda54', 'Try again')}
              </Button>
            </div>
          )}
        >
          <Suspense
            fallback={
              <Skeleton
                role="status"
                aria-label={t('auto.web.accounts.AccountsTabs.a7e5c5837f', 'Loading {{value0}}', {
                  value0: tab.label
                })}
                className="h-24 w-full rounded-lg"
              />
            }
          >
            <tab.Panel />
          </Suspense>
        </ErrorBoundary>
      </div>
    </div>
  )
}
