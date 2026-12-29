import { useEffect, useState } from 'react'
import { CopyIcon, EyeIcon, EyeOffIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Button } from './ui/button'
import { REVEAL_SECONDS } from './EmailModal'
import { revealEmailPassword } from './email-data'
import { humanOnly, onHuman } from './human-guard'

export function RowReveal({ id, address }: { id: string; address: string }) {
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (shown === null) return
    const t = setTimeout(() => setShown(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(t)
  }, [shown])
  const reveal = async () => {
    setBusy(true)
    try {
      setShown(await revealEmailPassword(id))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    if (shown === null) return
    try {
      await navigator.clipboard.writeText(shown)
      toast.success(`Password for ${address} copied.`)
    } catch {
      toast.error("The copy didn't work here. Select the password and copy it.")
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
        aria-label={`Reveal the password of ${address}`}
        className="relative z-10 -my-1"
        onClick={onHuman(() => void reveal())}
      >
        <EyeIcon aria-hidden />
        Password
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
        aria-label={`Copy the password of ${address}`}
        className="-my-1"
        onClick={onHuman(() => void copy())}
      >
        <CopyIcon aria-hidden />
        Copy
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Hide the password of ${address}`}
        className="-my-1"
        onClick={() => setShown(null)}
      >
        <EyeOffIcon aria-hidden />
        Hide
      </Button>
    </span>
  )
}
