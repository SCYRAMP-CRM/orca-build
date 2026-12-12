import './web-route-shell.css'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { WebBuildButton } from './WebBuildButton'
import { WebHome } from './WebHome'
import { WebRouteSearch } from './WebRouteSearch'
import { useWebRoute } from './use-web-route'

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
          {route === 'orca' ? orca : <WebHome />}
        </main>
        <nav
          aria-label={t('web.routes.navLabel', 'Main')}
          className="relative shrink-0 border-t border-border bg-background pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 sm:h-14">
            <div className="col-start-2 flex">
              <WebRouteSearch route={route} onNavigate={navigate} />
            </div>
            <div className="flex justify-self-end">
              <WebBuildButton />
            </div>
          </div>
        </nav>
      </div>
    </TooltipProvider>
  )
}
