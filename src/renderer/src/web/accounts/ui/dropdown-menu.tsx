import { createContext, useContext, type ComponentProps } from 'react'
import { CheckIcon } from 'lucide-react'
import { AnimatePresence, motion } from '../motion'
import { DropdownMenu as MenuPrimitive } from 'radix-ui'
import { useOpenState } from '../lib/use-open-state'
import { distance, dur, ease, scale, spring } from '../lib/motion'
import { cn } from '../class-names'
import { usePortalRoot } from './portal-root'

// DESIGN.md › Motion › Popover, menu: opacity + scale 0.96->1 + a 4px drift from the
// trigger edge on spring.popover; exit is a quick fade. The highlighted item uses
// state-press (the menu highlight) with an inset focus ring.
const OpenContext = createContext(false)

function DropdownMenu({
  open,
  defaultOpen,
  onOpenChange,
  ...props
}: ComponentProps<typeof MenuPrimitive.Root>) {
  const [isOpen, setOpen] = useOpenState({ open, defaultOpen, onOpenChange })
  return (
    <OpenContext value={isOpen}>
      <MenuPrimitive.Root open={isOpen} onOpenChange={setOpen} {...props} />
    </OpenContext>
  )
}

function DropdownMenuTrigger(props: ComponentProps<typeof MenuPrimitive.Trigger>) {
  return <MenuPrimitive.Trigger data-slot="dropdown-menu-trigger" {...props} />
}

function DropdownMenuContent({
  className,
  sideOffset = 6,
  side = 'bottom',
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.Content>) {
  const open = useContext(OpenContext)
  const portal = usePortalRoot()
  const drift = side === 'top' ? distance.sm : -distance.sm
  return (
    <AnimatePresence>
      {open && (
        <MenuPrimitive.Portal forceMount container={portal}>
          <MenuPrimitive.Content forceMount asChild side={side} sideOffset={sideOffset} {...props}>
            <motion.div
              data-slot="dropdown-menu-content"
              className={cn(
                'z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-48 overflow-y-auto',
                'rounded-lg border border-hairline-strong bg-surface-overlay p-1 text-body-strong shadow-overlay outline-none',
                className
              )}
              style={{ transformOrigin: 'var(--radix-dropdown-menu-content-transform-origin)' }}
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
          </MenuPrimitive.Content>
        </MenuPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

const itemClass =
  "focus-inset relative flex h-8 cursor-default items-center gap-2 rounded-sm px-2 text-body-sm outline-none focus-visible:outline-solid select-none data-[disabled]:opacity-50 data-[highlighted]:bg-state-press pointer-coarse:h-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-body"

function DropdownMenuItem({ className, ...props }: ComponentProps<typeof MenuPrimitive.Item>) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(itemClass, className)}
      {...props}
    />
  )
}

function DropdownMenuRadioGroup(props: ComponentProps<typeof MenuPrimitive.RadioGroup>) {
  return <MenuPrimitive.RadioGroup data-slot="dropdown-menu-radio-group" {...props} />
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(itemClass, 'pr-8', className)}
      {...props}
    >
      {children}
      <MenuPrimitive.ItemIndicator className="absolute right-2 flex">
        <CheckIcon className="text-ink" />
      </MenuPrimitive.ItemIndicator>
    </MenuPrimitive.RadioItem>
  )
}

function DropdownMenuLabel({ className, ...props }: ComponentProps<typeof MenuPrimitive.Label>) {
  return (
    <MenuPrimitive.Label
      data-slot="dropdown-menu-label"
      className={cn('caption-upper px-2 py-1.5 text-body', className)}
      {...props}
    />
  )
}

function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn('-mx-1 my-1 h-px bg-hairline', className)}
      {...props}
    />
  )
}

function DropdownMenuShortcut({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="dropdown-menu-shortcut"
      className={cn('ml-auto font-mono text-code-sm text-body', className)}
      {...props}
    />
  )
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut
}
