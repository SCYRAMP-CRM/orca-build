import type { ReactNode } from 'react'
import { disabledWords } from './disabled-words'
import { useTranslate } from '@/i18n/use-translate'

// caller gives (Enable). Nothing else of the row is on the page: no address, no password marker, no copy, no edit. This component only lays them out; it holds no handler, and what the button does is the caller's (EnableButton, fenced).

export interface DisabledItem {
  id: string
  name: string
  /** What it is (a provider, a platform), or null. */
  kind: string | null
  /** When it was disabled (ISO), or null when not known. */
  at: string | null
}

export function DisabledRows({
  on,
  label,
  items,
  action
}: {
  on: boolean
  label: string
  items: readonly DisabledItem[]
  action: (item: DisabledItem) => ReactNode
}) {
  const t = useTranslate()
  if (!on) return null
  if (items.length === 0)
    return (
      <p data-disabled-none role="status" className="mt-4 text-body-sm text-body">
        {t('auto.web.accounts.DisabledRows.a5e968c8c7', 'Nothing is disabled here.')}
      </p>
    )
  return (
    <section aria-label={label} data-disabled-rows className="mt-6 flex flex-col gap-2">
      <h3 className="text-title-sm text-ink">
        {label} <span className="text-body-sm font-normal text-body">({items.length})</span>
      </h3>
      <ul className="flex flex-col gap-2">
        {items.map((i) => (
          <li
            key={i.id}
            data-disabled-row
            data-row-id={i.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hairline bg-surface-card px-3 py-2"
          >
            <span className="min-w-0 flex-1 text-body-sm font-medium text-ink [overflow-wrap:anywhere]">
              {i.name}
              {i.kind && <span className="font-normal text-body"> · {i.kind}</span>}
            </span>
            <span className="text-caption text-body">{disabledWords(i.at)}</span>
            {action(i)}
          </li>
        ))}
      </ul>
    </section>
  )
}
