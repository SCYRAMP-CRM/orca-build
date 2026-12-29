import { ListTree } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { useKnowledgeOn } from './web-knowledge-enabled'
import './web-knowledge-button.css'

/** Opens the knowledge tree and goes back when pressed again. Drawn only when the server lets this person see it. */
export function WebKnowledgeButton({
  active,
  onPress
}: {
  active: boolean
  onPress: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const on = useKnowledgeOn()
  if (!on && !active) {
    return null
  }
  return (
    <Button
      type="button"
      variant="web-nav"
      size="web-nav"
      aria-pressed={active}
      onClick={onPress}
      data-web-knowledge=""
      // On a closed phone the bar has no room for one more icon beside Layout: Search would lose its word. The page
      // is then reached through Search pages, and the button is drawn only while the page is open (to go back).
      className={active ? 'max-sm:w-12' : 'max-sm:hidden'}
    >
      <ListTree aria-hidden className="size-5" />
      <span data-slot="web-knowledge-label" className="max-sm:sr-only">
        {t('web.routes.knowledge', 'Knowledge')}
      </span>
    </Button>
  )
}
