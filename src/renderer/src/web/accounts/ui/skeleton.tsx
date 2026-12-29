import type { ComponentProps } from 'react'
import { cn } from '../class-names'

// An opacity pulse (a loop, so keyframes are fine); static at 0.7 under reduced motion.
function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn(
        'animate-[skeleton-pulse_1600ms_var(--ease-standard)_infinite] rounded-sm bg-surface-strong motion-reduce:animate-none motion-reduce:opacity-70',
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
