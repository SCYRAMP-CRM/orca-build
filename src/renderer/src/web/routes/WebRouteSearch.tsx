import { useMemo, useRef, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { WebRouteSpotlight } from './WebRouteSpotlight'
import type { WebRouteChoice } from './web-route-search-model'
import type { WebRoute } from './web-route'

export function WebRouteSearch({
  route,
  onNavigate
}: {
  route: WebRoute
  onNavigate: (route: WebRoute) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [openedByKey, setOpenedByKey] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const choices = useMemo<WebRouteChoice[]>(
    () => [
      {
        route: 'home',
        label: t('web.routes.home', 'Home'),
        hint: t('web.routes.startPage', 'Start page')
      },
      {
        route: 'orca',
        label: t('web.routes.orca', 'Orca'),
        hint: t('web.routes.orcaHint', 'Projects, terminals and agents')
      }
    ],
    [t]
  )
  const label = t('web.routes.search', 'Search')

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            variant="web-nav"
            size="web-nav-icon"
            aria-label={label}
            aria-haspopup="dialog"
            aria-expanded={open}
            // Why: a click with no pointer (detail 0) is the keyboard, which keeps the field focused.
            onClick={(event) => {
              setOpenedByKey(event.detail === 0)
              setOpen(true)
            }}
          >
            <SearchIcon aria-hidden className="size-5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {label}
        </TooltipContent>
      </Tooltip>
      <WebRouteSpotlight
        open={open}
        onOpenChange={setOpen}
        openedByKey={openedByKey}
        choices={choices}
        current={route}
        restoreFocusTo={triggerRef}
        onChoose={(next) => {
          setOpen(false)
          onNavigate(next)
        }}
      />
    </>
  )
}
