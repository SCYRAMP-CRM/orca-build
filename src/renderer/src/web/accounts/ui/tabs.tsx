import { useId, useState, type ReactNode } from 'react'
import { AnimatePresence, LayoutGroup, motion } from '../motion'
import { distance, dur, ease, spring } from '../lib/motion'
import { cn } from '../class-names'

type Tab = { value: string; label: string; content: ReactNode }

// Underline tabs: a 2px ink underline glides between labels (spring.indicator) and the
// tab it opens on, when it is one of them; otherwise the first.
export function Tabs({
  tabs,
  className,
  initial
}: {
  tabs: Tab[]
  className?: string
  initial?: string
}) {
  const id = useId()
  const [value, setValue] = useState(tabs.find((t) => t.value === initial)?.value ?? tabs[0]?.value)
  const current = tabs.find((t) => t.value === value) ?? tabs[0]
  return (
    <div className={className}>
      <LayoutGroup id={id}>
        <div role="tablist" className="flex gap-5 border-b border-hairline">
          {tabs.map((t) => {
            const selected = t.value === current?.value
            return (
              <button
                key={t.value}
                type="button"
                role="tab"
                id={`${id}-${t.value}`}
                aria-selected={selected}
                aria-controls={`${id}-panel`}
                onClick={() => setValue(t.value)}
                className={cn(
                  'focus-inset relative h-9 text-nav',
                  selected ? 'text-ink' : 'text-body'
                )}
              >
                {t.label}
                {selected && (
                  <motion.span
                    layoutId="underline"
                    transition={spring.indicator}
                    className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-ink"
                  />
                )}
              </button>
            )
          })}
        </div>
      </LayoutGroup>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${current?.value}`}
        className="relative pt-4"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={current?.value}
            initial={{ opacity: 0, x: distance.md }}
            animate={{ opacity: 1, x: 0, transition: spring.smooth }}
            exit={{ opacity: 0, transition: { duration: dur.instant, ease: ease.exit } }}
          >
            {current?.content}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}
