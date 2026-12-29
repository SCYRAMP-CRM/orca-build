import { useId, type ReactNode } from 'react'
import { LayoutGroup, motion } from '../motion'
import { spring } from '../lib/motion'
import { cn } from '../class-names'

type Option<T extends string> = { value: T; label: ReactNode; icon?: ReactNode }

// The thumb glides between options (layoutId, spring.indicator). It carries a
// hairline-control edge, so the selected option shows at 3:1, not only by its label colour.
// `disabled` keeps the choice on show but takes no input (something it would cut off is out).
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled = false,
  className
}: {
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  const id = useId()
  return (
    <LayoutGroup id={id}>
      <div
        role="radiogroup"
        aria-label={label}
        aria-disabled={disabled || undefined}
        className={cn(
          'inline-flex h-9 items-center gap-0.5 rounded-md bg-surface-strong p-0.5 pointer-coarse:h-[48px]',
          disabled && 'opacity-50',
          className
        )}
        onKeyDown={(e) => {
          if (disabled || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
          e.preventDefault()
          const i = options.findIndex((o) => o.value === value)
          const next =
            options[(i + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length]
          onChange(next.value)
          e.currentTarget.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus()
        }}
      >
        {options.map((o) => {
          const selected = o.value === value
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={selected}
              tabIndex={selected ? 0 : -1}
              disabled={disabled}
              data-value={o.value}
              onClick={() => onChange(o.value)}
              className={cn(
                'relative flex h-full items-center gap-1.5 rounded-sm px-3 text-button pointer-coarse:min-w-11 pointer-coarse:justify-center',
                selected ? 'text-ink' : 'text-body'
              )}
            >
              {selected && (
                <motion.span
                  layoutId="thumb"
                  transition={spring.indicator}
                  className="absolute inset-0 rounded-sm border border-hairline-control bg-canvas"
                />
              )}
              <span className="relative flex items-center gap-1.5 [&_svg]:size-4">
                {o.icon}
                {o.label}
              </span>
            </button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}
