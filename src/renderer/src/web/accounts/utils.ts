import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// tailwind-merge has to know the custom text sizes, or it treats text-body-sm and
// text-ink as the same group and drops one of them.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display-mega',
            'display-xl',
            'display-lg',
            'display-md',
            'display-sm',
            'title-md',
            'title-sm',
            'body-md',
            'body-sm',
            'caption',
            'code',
            'code-sm',
            'button',
            'nav',
            'tab'
          ]
        }
      ]
    }
  }
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
