import { createContext, useContext, type ComponentProps } from 'react'
import { AnimatePresence, motion } from '../motion'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useOpenState } from '../lib/use-open-state'
import { distance, dur, ease, scale, spring } from '../lib/motion'
import { cn } from '../class-names'
import { usePortalRoot } from './portal-root'

// DESIGN.md › Motion › Popover, menu: opacity + scale 0.96->1 + a 4px drift from the trigger edge on
// spring.popover; exit is a quick fade (the same as the dropdown menu). The content is in a portal, so no
// card or scroll area can clip it; it keeps 16px from every edge of the window and scrolls inside when
// the window is shorter than it is. Radix does the rest: the focus moves into it when it opens, Esc closes it
// and gives the focus back to the button, a press outside closes it (the focus then goes to what was pressed,
// not back to the button), and the focus leaving it closes it.
const OpenContext = createContext(false)

function Popover({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Root>) {
  const [isOpen, setOpen] = useOpenState({ open, defaultOpen, onOpenChange })
  return (
    <OpenContext value={isOpen}>
      <PopoverPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />
    </OpenContext>
  )
}

function PopoverTrigger(props: ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />
}

function PopoverContent({
  className,
  sideOffset = 6,
  side = 'bottom',
  align = 'start',
  collisionPadding = 16,
  children,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  const open = useContext(OpenContext)
  const portal = usePortalRoot()
  const drift = side === 'top' ? distance.sm : -distance.sm
  return (
    <AnimatePresence>
      {open && (
        <PopoverPrimitive.Portal forceMount container={portal}>
          <PopoverPrimitive.Content
            forceMount
            asChild
            side={side}
            align={align}
            sideOffset={sideOffset}
            collisionPadding={collisionPadding}
            {...props}
          >
            <motion.div
              data-slot="popover-content"
              className={cn(
                'z-50 max-h-(--radix-popover-content-available-height) w-[min(26rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain',
                'rounded-lg border border-hairline-strong bg-surface-overlay p-4 text-body-strong shadow-overlay outline-none',
                className
              )}
              style={{ transformOrigin: 'var(--radix-popover-content-transform-origin)' }}
              initial={{ opacity: 0, scale: scale.enter, y: drift }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: spring.popover }}
              exit={{
                opacity: 0,
                pointerEvents: 'none',
                transition: { duration: dur.instant, ease: ease.exit }
              }}
            >
              {children}
            </motion.div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

export { Popover, PopoverContent, PopoverTrigger }
