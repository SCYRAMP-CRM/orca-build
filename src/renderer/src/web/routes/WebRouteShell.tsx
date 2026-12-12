import './web-route-shell.css'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { WebHome } from './WebHome'
import { WebRouteSearch } from './WebRouteSearch'
import { useWebRoute } from './use-web-route'

export function WebRouteShell({ orca }: { orca: React.ReactNode }): React.JSX.Element {
  const t = useTranslate()
  const { route, navigate } = useWebRoute()

  return (
    <TooltipProvider>
      <div className="flex h-full w-full flex-col">
        <main className="web-route-main relative min-h-0 flex-1 overflow-y-auto">
          {route === 'orca' ? orca : <WebHome />}
        </main>
        <nav
          aria-label={t('web.routes.navLabel', 'Main')}
          className="relative flex shrink-0 justify-center border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <div className="flex h-16 w-full min-w-0 items-center justify-evenly px-3 sm:h-14 sm:w-auto sm:max-w-full sm:px-4">
            <WebRouteSearch route={route} onNavigate={navigate} />
          </div>
        </nav>
      </div>
    </TooltipProvider>
  )
}
