import { CheckIcon } from 'lucide-react'
import { humanOnly, isHuman } from '../human'
import { cn } from '../class-names'

type Choice<T extends string> = { value: T; label: string }

// A row of choices that wraps (a segmented control is one line, and six efforts do not fit a 360px
// phone): one pill each, the chosen one with the nav pill's fill and edge and a check, so it is not
// colour alone. 36px tall, 44px on touch. Arrow keys move and choose, as a radio group does.
//
// `disabled` (a save is under way, or the setting has not loaded) is aria-disabled, never the disabled
// attribute: a pill that has the focus when it is DISABLED drops it, and nothing takes it back, so a keyboard
// user tapped a pill and lost their place until (and after) the request ended. An aria-disabled pill keeps the
// focus and its place in the tab order, says it is unavailable, and ignores the press.
export function ChoicePills<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  personOnly = false,
  className
}: {
  label: string
  options: Choice<T>[]
  value: T
  onChange: (value: T) => void
  disabled?: boolean
  /**
   * or an arrow key that did not come from a real tap or key (`isTrusted`: a script's, the driver's) changes nothing. Left out: the group is exactly as it was.
   */
  personOnly?: boolean
  className?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      {...(personOnly ? humanOnly : {})}
      className={cn('flex flex-wrap gap-1.5', className)}
      onKeyDown={(e) => {
        if (disabled || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
        e.preventDefault()
        if (personOnly && !isHuman(e)) return
        const i = Math.max(
          0,
          options.findIndex((o) => o.value === value)
        )
        const next =
          options[(i + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length]
        onChange(next.value)
        e.currentTarget
          .querySelectorAll<HTMLButtonElement>('[role="radio"]')
          [options.indexOf(next)]?.focus()
      }}
    >
      {options.map((o) => {
        const chosen = o.value === value
        return (
          <button
            key={o.value || 'default'}
            type="button"
            role="radio"
            aria-checked={chosen}
            tabIndex={chosen ? 0 : -1}
            aria-disabled={disabled || undefined}
            onClick={(e) => {
              if (personOnly && !isHuman(e)) return
              if (!disabled && !chosen) onChange(o.value)
            }}
            className={cn(
              'state-layer focus-inset inline-flex h-9 items-center gap-1 rounded-md border px-3 text-button whitespace-nowrap pointer-coarse:h-11 aria-disabled:pointer-events-none aria-disabled:opacity-60',
              chosen
                ? 'border-hairline-control bg-surface-strong text-ink'
                : 'border-hairline text-body-strong'
            )}
          >
            {chosen && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
