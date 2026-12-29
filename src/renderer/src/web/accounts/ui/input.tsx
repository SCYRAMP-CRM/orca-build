import type { ComponentProps } from 'react'
import { cn } from '../class-names'

// The border is hairline-control (3:1 in every theme); focus is the global 2px outline.
// Phones get 16px text so the browser does not zoom into the field.
function Input({ className, type, ...props }: ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-9 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong',
        'placeholder:text-body disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-error',
        'pointer-coarse:h-11 pointer-coarse:text-body-md',
        className
      )}
      {...props}
    />
  )
}

export { Input }
