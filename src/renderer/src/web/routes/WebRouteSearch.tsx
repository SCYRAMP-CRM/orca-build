import { useMemo, useRef, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { WebRouteSpotlight } from './WebRouteSpotlight'
import { webSearchChoices, type WebSearchChoice } from './web-route-search-model'
import type { WebRoute } from './web-route'

export function WebRouteSearch({
  route,
  onNavigate,
  onOpenNotes
}: {
  route: WebRoute
  onNavigate: (route: WebRoute) => void
  onOpenNotes: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const choices = useMemo(() => webSearchChoices(t), [t])

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="web-nav"
        size="web-nav"
        className="mx-auto min-w-0 max-w-xl flex-1 justify-start"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <SearchIcon aria-hidden className="size-5" />
        <span className="truncate font-normal text-muted-foreground">
          {t('web.routes.searchLabel', 'Search pages')}
        </span>
      </Button>
      <WebRouteSpotlight
        open={open}
        onOpenChange={setOpen}
        choices={choices}
        current={route}
        restoreFocusTo={triggerRef}
        onChoose={(choice: WebSearchChoice) => {
          setOpen(false)
          if (choice.action === 'notes') {
            onOpenNotes()
          } else if (choice.route) {
            onNavigate(choice.route)
          }
        }}
      />
    </>
  )
}
