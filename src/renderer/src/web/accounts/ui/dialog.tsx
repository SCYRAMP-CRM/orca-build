import { createContext, useContext, type ComponentProps, type CSSProperties } from 'react'
import { XIcon } from 'lucide-react'
import { AnimatePresence, motion } from '../motion'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { useOpenState } from '../lib/use-open-state'
import { distance, dur, ease, scale, spring } from '../lib/motion'
import { cn } from '../class-names'
import { usePortalRoot } from './portal-root'
import { Button } from './button'
import { useTranslate } from '@/i18n/use-translate'

// DESIGN.md › Motion › Dialog: the scrim fades (base); the panel comes in with opacity,
// scale 0.96->1 and y 8->0 on spring.smooth, and leaves with opacity and scale 0.98 (fast,
// exit easing). Exiting nodes take no input. Solid scrim, no blur.
const OpenContext = createContext(false)
const ModalContext = createContext(true)

function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  modal = true,
  ...props
}: ComponentProps<typeof DialogPrimitive.Root>) {
  const [isOpen, setOpen] = useOpenState({ open, defaultOpen, onOpenChange })
  return (
    <OpenContext value={isOpen}>
      <ModalContext value={modal}>
        <DialogPrimitive.Root open={isOpen} onOpenChange={setOpen} modal={modal} {...props} />
      </ModalContext>
    </OpenContext>
  )
}

function DialogTrigger(props: ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogClose(props: ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  overlayStyle,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
  overlayStyle?: CSSProperties
}) {
  const t = useTranslate()
  const open = useContext(OpenContext)
  const portal = usePortalRoot()
  const modal = useContext(ModalContext)
  return (
    <AnimatePresence>
      {open && (
        <DialogPrimitive.Portal forceMount container={portal}>
          <DialogPrimitive.Overlay forceMount asChild>
            <motion.div
              className="fixed inset-0 z-50 bg-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: dur.base, ease: ease.standard } }}
              exit={{
                opacity: 0,
                pointerEvents: 'none',
                transition: { duration: dur.fast, ease: ease.exit }
              }}
            />
          </DialogPrimitive.Overlay>
          {!modal && (
            <motion.div
              data-slot="dialog-scrim"
              className="fixed inset-0 z-50 bg-scrim"
              style={overlayStyle}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: dur.base, ease: ease.standard } }}
              exit={{
                opacity: 0,
                pointerEvents: 'none',
                transition: { duration: dur.fast, ease: ease.exit }
              }}
            />
          )}
          <DialogPrimitive.Content forceMount asChild {...props}>
            <motion.div
              data-slot="dialog-content"
              className={cn(
                // Centred by inset + auto margins, so motion owns the transform.
                'fixed inset-0 z-50 m-auto grid h-fit w-[calc(100%-2rem)] max-w-120 gap-4',
                'rounded-xl border border-hairline-strong bg-surface-overlay p-6 shadow-overlay outline-none',
                className
              )}
              initial={{ opacity: 0, scale: scale.enter, y: distance.md }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: spring.smooth }}
              exit={{
                opacity: 0,
                scale: scale.exit,
                pointerEvents: 'none',
                transition: { duration: dur.fast, ease: ease.exit }
              }}
            >
              {children}
              {showCloseButton && (
                <DialogPrimitive.Close asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="absolute top-3 right-3"
                    aria-label={t('auto.web.accounts.ui.dialog.15c2fc42e8', 'Close')}
                  >
                    <XIcon />
                  </Button>
                </DialogPrimitive.Close>
              )}
            </motion.div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      )}
    </AnimatePresence>
  )
}

function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-header"
      className={cn('flex flex-col gap-1.5 pr-8', className)}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
      {...props}
    />
  )
}

function DialogTitle({ className, ...props }: ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn('text-title-md text-ink', className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn('text-body-sm text-body', className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription
}
