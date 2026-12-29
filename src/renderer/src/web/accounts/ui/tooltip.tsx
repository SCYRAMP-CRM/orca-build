import { createContext, useContext, type ComponentProps } from 'react'
import { AnimatePresence, motion } from '../motion'
import { Tooltip as TooltipPrimitive } from 'radix-ui'
import { useOpenState } from '../lib/use-open-state'
import { dur, ease, scale } from '../lib/motion'
import { cn } from '../class-names'
import { usePortalRoot } from './portal-root'

// DESIGN.md › Motion › Tooltip: after 400ms (0 once one is showing), opacity + scale 0.96->1
// on fast/out-expo; exit is an opacity fade. Inverse slab, small radius.
function TooltipProvider({
  delayDuration = 400,
  skipDelayDuration = 300,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Provider>) {
  return (
    <TooltipPrimitive.Provider
      delayDuration={delayDuration}
      skipDelayDuration={skipDelayDuration}
      {...props}
    />
  )
}

const OpenContext = createContext(false)

function Tooltip({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Root>) {
  const [isOpen, setOpen] = useOpenState({ open, defaultOpen, onOpenChange })
  return (
    <OpenContext value={isOpen}>
      <TooltipPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />
    </OpenContext>
  )
}

function TooltipTrigger(props: ComponentProps<typeof TooltipPrimitive.Trigger>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />
}

function TooltipContent({
  className,
  sideOffset = 6,
  children,
  ...props
}: ComponentProps<typeof TooltipPrimitive.Content>) {
  const open = useContext(OpenContext)
  const portal = usePortalRoot()
  return (
    <AnimatePresence>
      {open && (
        <TooltipPrimitive.Portal forceMount container={portal}>
          <TooltipPrimitive.Content forceMount asChild sideOffset={sideOffset} {...props}>
            <motion.div
              data-slot="tooltip-content"
              className={cn(
                'z-50 max-w-64 rounded-sm bg-surface-inverse px-2 py-1 text-caption text-on-inverse',
                className
              )}
              style={{ transformOrigin: 'var(--radix-tooltip-content-transform-origin)' }}
              initial={{ opacity: 0, scale: scale.enter }}
              animate={{
                opacity: 1,
                scale: 1,
                transition: { duration: dur.fast, ease: ease.outExpo }
              }}
              exit={{ opacity: 0, transition: { duration: dur.instant, ease: ease.exit } }}
            >
              {children}
            </motion.div>
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider }
