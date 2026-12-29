import { useSyncExternalStore, type CSSProperties } from 'react'
import { InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import { CircleCheckIcon } from '../icons'
import {
  toast as sonnerToast,
  Toaster as Sonner,
  type ExternalToast,
  type ToasterProps
} from 'sonner'
import { useMediaQuery } from '../lib/use-media-query'

function useMode(): 'light' | 'dark' {
  return useSyncExternalStore(
    (onChange) => {
      const observer = new MutationObserver(onChange)
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
      return () => observer.disconnect()
    },
    () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'),
    () => 'light'
  )
}

// sonner, on our tokens. index.css limits its transitions to transform and opacity, so the
// stack never animates height (DESIGN.md › Motion › Toast). Bottom right on desktop, top
// centre on phones.
const ACCOUNTS_TOASTER = 'accounts'

function Toaster(props: ToasterProps) {
  const mode = useMode()
  const phone = useMediaQuery('(max-width: 639px)')
  return (
    <Sonner
      id={ACCOUNTS_TOASTER}
      theme={mode}
      position={phone ? 'top-center' : 'bottom-right'}
      expand
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-body" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <OctagonXIcon className="size-4 text-error" />,
        loading: <Loader2Icon className="size-4 animate-spin text-body" />
      }}
      style={
        {
          '--normal-bg': 'var(--surface-overlay)',
          '--normal-text': 'var(--body-strong)',
          '--normal-border': 'var(--hairline-strong)',
          '--border-radius': 'var(--shape-lg)',
          fontFamily: 'var(--font-sans)'
        } as CSSProperties
      }
      {...props}
    />
  )
}

/** The page's own toasts: they carry the page's toaster id, so Orca's own toaster never draws them (and ours draws nothing of Orca's). */
const withId = (o?: ExternalToast): ExternalToast => ({ toasterId: ACCOUNTS_TOASTER, ...o })
const toast = Object.assign(
  (message: Parameters<typeof sonnerToast>[0], o?: ExternalToast) =>
    sonnerToast(message, withId(o)),
  {
    success: (message: Parameters<typeof sonnerToast.success>[0], o?: ExternalToast) =>
      sonnerToast.success(message, withId(o)),
    error: (message: Parameters<typeof sonnerToast.error>[0], o?: ExternalToast) =>
      sonnerToast.error(message, withId(o)),
    info: (message: Parameters<typeof sonnerToast.info>[0], o?: ExternalToast) =>
      sonnerToast.info(message, withId(o)),
    warning: (message: Parameters<typeof sonnerToast.warning>[0], o?: ExternalToast) =>
      sonnerToast.warning(message, withId(o)),
    message: (message: Parameters<typeof sonnerToast.message>[0], o?: ExternalToast) =>
      sonnerToast.message(message, withId(o)),
    dismiss: sonnerToast.dismiss
  }
)

export { Toaster, toast }
