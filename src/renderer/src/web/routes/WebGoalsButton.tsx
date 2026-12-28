import { Target } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

/**
 * Opens the CRM's Goals page inside Orca, and closes it again: pressed while Goals is open it returns to where it
 * came from. The label shows from `sm` up; below that the icon stands alone and the label is read aloud.
 */
export function WebGoalsButton({
  active,
  onPress
}: {
  active: boolean
  onPress: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Button
      type="button"
      variant="web-nav"
      size="web-nav"
      aria-pressed={active}
      onClick={onPress}
      data-web-goals=""
      className="max-sm:w-12"
    >
      <Target aria-hidden className="size-5" />
      <span data-slot="web-goals-label" className="max-sm:sr-only">
        {t('web.routes.goals', 'Goals')}
      </span>
    </Button>
  )
}
