import { motion } from '../motion'
import { spring } from '../lib/motion'
import { cn } from '../class-names'

// Progress grows by scaleX from the left, never by width.
export function ProgressBar({
  value,
  label,
  className
}: {
  value: number
  label: string
  className?: string
}) {
  const v = Math.min(1, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      className={cn('h-1.5 overflow-hidden rounded-pill bg-surface-strong', className)}
    >
      <motion.div
        className="h-full origin-left rounded-pill bg-brand"
        initial={false}
        animate={{ scaleX: v }}
        transition={spring.smooth}
      />
    </div>
  )
}
