import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import { cn } from '../class-names'

// Badges are the one place for uppercase (DESIGN.md › Typography). Each tone's text passes
// 4.5:1 on its own soft fill in every theme (design/tools/check-contrast.mjs).
const errorTone = 'bg-error-soft text-error'
const badgeVariants = cva(
  'caption-upper inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-pill px-2 whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3',
  {
    variants: {
      tone: {
        neutral: 'bg-surface-strong text-body-strong',
        outline: 'border border-hairline-control text-body',
        success: 'bg-success-soft text-success',
        warning: 'bg-warning-soft text-warning',
        error: errorTone,
        preview: 'bg-preview-soft text-preview'
      }
    },
    defaultVariants: { tone: 'neutral' }
  }
)

function Badge({
  className,
  tone,
  asChild = false,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span'
  return <Comp data-slot="badge" className={cn(badgeVariants({ tone }), className)} {...props} />
}

export { Badge }
