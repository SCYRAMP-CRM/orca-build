import { useEffect, useRef, useState } from 'react'
import { Columns3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { LayoutWindow } from './LayoutWindow'

/**
 * The one Layout button of the bottom bar. It carries no layout names or numbers; the window it opens has them.
 * On a phone it is an icon, still named for screen readers.
 */
export function LayoutButton({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  // The window is not a Radix trigger's child, so focus is given back to the button here when it closes.
  useEffect(() => {
    if (wasOpen.current && !open) {
      requestAnimationFrame(() => buttonRef.current?.focus())
    }
    wasOpen.current = open
  }, [open])
  const label = t('components.layoutPage.buttonLabel', 'Layout')
  return (
    <>
      <Button
        ref={buttonRef}
        type="button"
        variant="web-nav"
        size={compact ? 'web-nav-icon' : 'web-nav'}
        data-layout-button=""
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Columns3 aria-hidden className="size-5" />
        {compact ? null : (
          <span className="hidden sm:inline">{t('components.layoutPage.title', 'Layout')}</span>
        )}
      </Button>
      <LayoutWindow open={open} onOpenChange={setOpen} showScreenCount={!compact} />
    </>
  )
}
