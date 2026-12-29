import type { ComponentProps } from 'react'
import { Switch as SwitchPrimitive } from 'radix-ui'
import { cn } from '../class-names'

// The "on" track is a second layer that fades in; the thumb slides on transform. Both are
// CSS transitions, so a fast double-tap reverses from wherever they are.
function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'group/switch relative inline-flex h-5 w-9 shrink-0 items-center rounded-pill border border-hairline-control bg-surface-strong',
        // On a touch screen the target is 50 x 44 px (DESIGN: every control is at least 44 px): an invisible area around the drawn switch.
        "pointer-coarse:before:absolute pointer-coarse:before:-inset-x-2 pointer-coarse:before:-inset-y-[13px] pointer-coarse:before:content-['']",
        'disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary',
        className
      )}
      {...props}
    >
      <span
        aria-hidden
        className="absolute inset-0 rounded-pill bg-primary opacity-0 transition-opacity duration-(--dur-fast) ease-standard group-data-[state=checked]/switch:opacity-100"
      />
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none relative block size-3.5 translate-x-0.5 rounded-full bg-body',
          'transition-transform duration-(--dur-base) ease-out-expo data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-on-primary',
          'motion-reduce:transition-none'
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
