import { useCallback, useState } from 'react'

type OpenProps = { open?: boolean; defaultOpen?: boolean; onOpenChange?: (open: boolean) => void }

// Radix primitives unmount their content on close. To give it an exit animation, the
// wrappers in components/ui track "open" themselves and render the content with forceMount
// inside AnimatePresence. Works controlled (open + onOpenChange) or uncontrolled.
export function useOpenState({ open: openProp, defaultOpen = false, onOpenChange }: OpenProps) {
  const [inner, setInner] = useState(defaultOpen)
  const open = openProp ?? inner
  const setOpen = useCallback(
    (next: boolean) => {
      if (openProp === undefined) setInner(next)
      onOpenChange?.(next)
    },
    [openProp, onOpenChange]
  )
  return [open, setOpen] as const
}
