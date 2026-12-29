import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import { cn } from '../class-names'

// shadcn's button, re-tokened to DESIGN.md › Buttons. At most one primary per view, shell
// included. Hover and press are opacity-faded layers (state-layer); press also scales.
// Nothing transitions colour, and focus is the global 2px outline.
const buttonVariants = cva(
  [
    'state-layer inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-button whitespace-nowrap select-none',
    'transition-transform duration-(--dur-fast) ease-standard active:scale-[0.97] motion-reduce:active:scale-100',
    'disabled:pointer-events-none disabled:opacity-50',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
  ],
  {
    variants: {
      variant: {
        primary: 'state-layer-primary bg-primary text-on-primary',
        secondary: 'border border-hairline-control bg-surface-card text-ink',
        ghost: 'text-body-strong',
        link: 'text-text-link underline decoration-1 underline-offset-[3px] before:hidden after:hidden hover:decoration-2 active:scale-100',
        danger: 'border border-hairline-control bg-surface-card text-error'
      },
      size: {
        default: 'h-9 px-4 pointer-coarse:h-11',
        sm: 'h-8 px-3',
        lg: 'h-10 px-[18px] pointer-coarse:h-11',
        icon: 'size-9 text-body active:scale-[0.92] pointer-coarse:size-11'
      }
    },
    defaultVariants: { variant: 'primary', size: 'default' }
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button'
  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? 'primary'}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Button }
