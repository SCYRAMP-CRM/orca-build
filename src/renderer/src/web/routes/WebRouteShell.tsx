import { Suspense } from 'react'
import './web-route-shell.css'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { WebBuildButton } from './WebBuildButton'
import { WebHome } from './WebHome'
import { WebRouteSearch } from './WebRouteSearch'
import { useWebRoute } from './use-web-route'

const WebChatNames = lazyWithRetry(() => import('./WebChatNames'))

export function WebRouteShell({ orca }: { orca: React.ReactNode }): React.JSX.Element {
  const t = useTranslate()
  const { route, navigate } = useWebRoute()

  return (
    <TooltipProvider>
      <div className="flex h-full w-full flex-col">
        <main
          data-web-route-main=""
          className="relative min-h-0 flex-1 overflow-y-auto scrollbar-sleek"
        >
          {route === 'orca' ? (
            orca
          ) : route === 'chats' ? (
            <Suspense fallback={null}>
              <WebChatNames />
            </Suspense>
          ) : (
            <WebHome />
          )}
        </main>
        <nav
          aria-label={t('web.routes.navLabel', 'Main')}
          className="relative shrink-0 border-t border-border bg-shell-frame pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex h-16 items-center gap-3 px-3 sm:h-14">
            <WebRouteSearch route={route} onNavigate={navigate} />
            <WebBuildButton />
          </div>
        </nav>
      </div>
    </TooltipProvider>
  )
}
