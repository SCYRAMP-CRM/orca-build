import type { ComponentType, ReactNode } from 'react'
import { motion } from '../motion'
import { dur, ease } from '../lib/motion'
import { cn } from '../class-names'

// DESIGN.md › Empty, loading and error states, inside a page column or a panel: a 48px plate with
// a 20px icon, a title, a line or two, and an action. The plate is the error tone for a failure.
export function Notice({
  icon: Icon,
  title,
  detail,
  tone = 'neutral',
  className,
  children
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  detail: ReactNode
  tone?: 'neutral' | 'error'
  className?: string
  children?: ReactNode
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: dur.fast, ease: ease.standard } }}
      className={cn(
        'mx-auto flex max-w-[480px] flex-col items-center gap-3 py-14 text-center',
        className
      )}
    >
      <span
        className={cn(
          'grid size-12 place-items-center rounded-md',
          tone === 'error' ? 'bg-error-soft' : 'bg-surface-strong'
        )}
      >
        <Icon className={cn('size-5', tone === 'error' ? 'text-error' : 'text-body')} />
      </span>
      <h2 className="text-title-md text-ink">{title}</h2>
      <p className="max-w-[44ch] text-body-sm text-body">{detail}</p>
      {children && <div className="mt-2 flex w-full flex-col items-center gap-3">{children}</div>}
    </motion.div>
  )
}
