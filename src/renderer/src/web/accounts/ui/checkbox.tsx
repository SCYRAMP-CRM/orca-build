import type { ComponentProps } from 'react'
import { CheckIcon } from 'lucide-react'
import { Checkbox as CheckboxPrimitive } from 'radix-ui'
import { cn } from '../class-names'

// DESIGN.md › Forms: 16px, a hairline-control edge on surface-strong; checked, the primary
// fill with an on-primary check. The fill fades in and the check scales up from `swap`
// (0.6), both CSS transitions, so a quick double tap reverses mid-way. An invisible ::after
// makes the hit area 44px without growing the box.
function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'group/checkbox relative grid size-4 shrink-0 place-items-center rounded-xs border border-hairline-control bg-surface-strong',
        "after:absolute after:-inset-3.5 after:content-['']",
        'disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className="absolute -inset-px rounded-[inherit] bg-primary opacity-0 transition-opacity duration-(--dur-fast) ease-standard group-data-[state=checked]/checkbox:opacity-100"
      />
      <CheckIcon
        aria-hidden
        strokeWidth={3}
        className={cn(
          'relative size-3 scale-60 text-on-primary opacity-0 transition-[scale,opacity] duration-(--dur-fast) ease-out-expo',
          'group-data-[state=checked]/checkbox:scale-100 group-data-[state=checked]/checkbox:opacity-100 motion-reduce:scale-100'
        )}
      />
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
