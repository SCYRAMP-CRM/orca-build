import { runWithFinally } from '@/lib/run-with-finally'
import { useEffect, useState } from 'react'
import { CopyIcon, EyeIcon, EyeOffIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Button } from './ui/button'
import { REVEAL_SECONDS } from './EmailModal'
import { revealEmailPassword } from './email-data'
import { humanOnly, onHuman } from './human-guard'
import { useTranslate } from '@/i18n/use-translate'

export function RowReveal({ id, address }: { id: string; address: string }) {
  const t = useTranslate()
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (shown === null) return
    const hideTimer = setTimeout(() => setShown(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(hideTimer)
  }, [shown])
  const reveal = async () => {
    setBusy(true)
    return runWithFinally(
      async () => {
        try {
          setShown(await revealEmailPassword(id))
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e))
        }
      },
      () => {
        setBusy(false)
      }
    )
  }
  const copy = async () => {
    if (shown === null) return
    try {
      await navigator.clipboard.writeText(shown)
      toast.success(
        t('auto.web.accounts.EmailReveal.dcdfb66f2e', 'Password for {{value0}} copied.', {
          value0: address
        })
      )
    } catch {
      toast.error(
        t(
          'auto.web.accounts.EmailReveal.80a3809f45',
          "The copy didn't work here. Select the password and copy it."
        )
      )
    }
  }
  if (shown === null)
    return (
      <Button
        {...humanOnly}
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        aria-label={t(
          'auto.web.accounts.EmailReveal.177bdf203c',
          'Reveal the password of {{value0}}',
          { value0: address }
        )}
        className="relative z-10 -my-1"
        onClick={onHuman(() => void reveal())}
      >
        <EyeIcon aria-hidden />
        {t('auto.web.accounts.EmailReveal.a6492c3eb2', 'Password')}
      </Button>
    )
  return (
    <span
      {...humanOnly}
      role="status"
      aria-live="polite"
      className="relative z-10 inline-flex flex-wrap items-center gap-1.5"
    >
      <span data-private="" className="font-mono text-code-sm break-all text-body-strong">
        {shown}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t(
          'auto.web.accounts.EmailReveal.c7d8e576c9',
          'Copy the password of {{value0}}',
          { value0: address }
        )}
        className="-my-1"
        onClick={onHuman(() => void copy())}
      >
        <CopyIcon aria-hidden />
        {t('auto.web.accounts.EmailReveal.588a654a95', 'Copy')}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t(
          'auto.web.accounts.EmailReveal.f7d3035b14',
          'Hide the password of {{value0}}',
          { value0: address }
        )}
        className="-my-1"
        onClick={() => setShown(null)}
      >
        <EyeOffIcon aria-hidden />
        {t('auto.web.accounts.EmailReveal.86c8139c47', 'Hide')}
      </Button>
    </span>
  )
}
