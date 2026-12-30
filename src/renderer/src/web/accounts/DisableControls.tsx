import { useState } from 'react'
import { BanIcon, RotateCcwIcon } from 'lucide-react'
import { Button } from './ui/button'
import { humanOnly, onHuman } from './human-guard'
import { useTranslate } from '@/i18n/use-translate'

// at their definitions (cfg.fencedComponents), so every place that uses them is fenced by what they are.

/** The small buttons are 44 px high on a touch screen (DESIGN.md: under pointer: coarse every control is at least touch-min); the library's size="sm" is 32 px on every pointer. */
const touchBtn = 'pointer-coarse:h-11'

export function DisableOnce({
  label,
  question,
  onConfirm
}: {
  label: string
  question: string
  onConfirm: () => void
}) {
  const t = useTranslate()
  const [asking, setAsking] = useState(false)
  if (!asking)
    return (
      <Button
        {...humanOnly}
        variant="secondary"
        size="sm"
        className={touchBtn}
        aria-label={label}
        onClick={onHuman(() => setAsking(true))}
      >
        <BanIcon aria-hidden />
        {t('auto.web.accounts.DisableControls.a0cf647ae4', 'Disable')}
      </Button>
    )
  return (
    <div
      {...humanOnly}
      role="group"
      aria-label={question}
      className="flex flex-wrap items-center gap-2 text-body-sm text-body-strong"
    >
      <span>{question}</span>
      <Button variant="secondary" size="sm" className={touchBtn} onClick={onHuman(onConfirm)}>
        {t('auto.web.accounts.DisableControls.e18f65bc75', 'Yes, disable')}
      </Button>
      <Button variant="ghost" size="sm" className={touchBtn} onClick={() => setAsking(false)}>
        {t('auto.web.accounts.DisableControls.668a1dd463', 'Keep it')}
      </Button>
    </div>
  )
}

export function EnableButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const t = useTranslate()
  return (
    <Button
      {...humanOnly}
      variant="secondary"
      size="sm"
      className={touchBtn}
      aria-label={label}
      onClick={onHuman(onConfirm)}
    >
      <RotateCcwIcon aria-hidden />
      {t('auto.web.accounts.DisableControls.8dcf81eaf2', 'Enable')}
    </Button>
  )
}
