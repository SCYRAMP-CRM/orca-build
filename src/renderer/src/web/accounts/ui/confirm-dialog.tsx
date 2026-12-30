import { runWithFinally } from '@/lib/run-with-finally'
import { useState, type ReactNode } from 'react'
import { Button } from './button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from './dialog'
import { useTranslate } from '@/i18n/use-translate'

/** Asks before something that can't be undone (a red label on a secondary, never a red fill). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  detail,
  action,
  onConfirm
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  detail: ReactNode
  action: string
  onConfirm: () => Promise<unknown>
}) {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const confirm = async () => {
    setBusy(true)
    setError(null)
    return runWithFinally(
      async () => {
        try {
          await onConfirm()
          onOpenChange(false)
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e))
        }
      },
      () => {
        setBusy(false)
      }
    )
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) setError(null)
        onOpenChange(o)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{detail}</DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-caption text-error">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {t('auto.web.accounts.ui.confirm.dialog.3ca4ab80b2', 'Cancel')}
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void confirm()}>
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
