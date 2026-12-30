import { CheckIcon, ExternalLinkIcon, PlusIcon } from 'lucide-react'
import { ProgressBar } from './ui/progress-bar'
import { cn } from './class-names'
import { dateWords } from '../../../../shared/accounts-tabs/accounts-table'
import type { CodebaseRow } from '../../../../shared/accounts-tabs/codebase-accounts'
import {
  filledWords,
  glance,
  listWords,
  shortAddress,
  tabAria,
  type TabId,
  type TabPart
} from '../../../../shared/accounts-tabs/codebase-glance'
import { CopyButton } from './DataTable'
import { useTranslate } from '@/i18n/use-translate'

// is missing: its name and state, what it is built with, who owns it, the repository (a link, with a copy button), one chip per tab of its window (Frontend, Backend, DB; the old four when Settings
// asks), and a line "3 of 4 filled in". What is missing is NOT a wall of dashes: it is one gentle prompt, "Add repository, owner and stack", that opens the edit form.
// A tap anywhere on the card opens the codebase (the name is the button and stretches over the card); a chip opens it AT that tab; the repository link, its copy button, the chips and the prompt
// sit above that stretch. UI only: the cards read the list's own safe fields (shared/codebase-glance.ts) and nothing else; a hidden address says only that it is hidden.

export interface CardActions {
  /** Opens the codebase's window, at a tab when one is named. */
  open: (row: CodebaseRow, tab?: TabId) => void
  /** Opens the edit form (to add what is missing). */
  add: (row: CodebaseRow) => void
}

// A control drawn 32 px high on every screen; on a touch screen an invisible strip above and below it makes its hit area 44 px (DESIGN.md › Touch Targets), and it fits inside the 8 px gaps between rows.
const touch44 =
  "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1.5 pointer-coarse:before:content-['']"

function Chip({ tab, onOpen }: { tab: TabPart; onOpen: () => void }) {
  const t = useTranslate()
  const known = tab.count > 0
  return (
    <button
      type="button"
      data-part={tab.id}
      data-state={known ? 'listed' : 'open'}
      aria-label={tabAria(tab)}
      title={t('auto.web.accounts.CodebaseCards.2986b224c0', 'Open {{value0}}', {
        value0: tab.label
      })}
      onClick={onOpen}
      className={cn(
        'focus-inset relative z-10 inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border px-2.5 text-body-sm',
        touch44,
        known
          ? 'border-hairline-control bg-surface-strong text-body-strong'
          : 'border-hairline text-body'
      )}
    >
      {known && <CheckIcon aria-hidden className="size-3.5 shrink-0" />}
      <span className="truncate">{tab.label}</span>
      {known && <span className="shrink-0 tabular-nums text-body">{tab.count}</span>}
    </button>
  )
}

function Card({ row, five, actions }: { row: CodebaseRow; five: boolean; actions: CardActions }) {
  const t = useTranslate()
  const g = glance(row, five)
  const missing = g.fields.filter((f) => !f.filled)
  const facts = [
    row.owner ? `Owner: ${row.owner}` : null,
    row.services.length > 0 ? `Product: ${row.services.join(', ')}` : null
  ].filter((x): x is string => x !== null)
  const web = g.repo.url !== null && /^https?:\/\//i.test(g.repo.url)
  return (
    <li
      data-card
      data-codebase-card
      data-row-id={row.id}
      className={cn(
        'state-layer relative flex flex-col gap-2 rounded-lg border border-hairline bg-surface-card p-3 sm:p-4',
        row.retired && 'opacity-70'
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => actions.open(row)}
          className="focus-inset min-w-0 flex-1 text-left text-body-md font-medium text-ink [overflow-wrap:anywhere] after:absolute after:inset-0 after:content-['']"
        >
          {row.name}
        </button>
        <span
          data-status
          className="inline-flex shrink-0 items-center gap-1.5 pt-0.5 text-caption text-body-strong"
        >
          <span
            aria-hidden
            className={cn(
              'size-2 rounded-full',
              row.retired ? 'border border-hairline-control' : 'bg-success'
            )}
          />
          {row.retired
            ? t('auto.web.accounts.CodebaseCards.77944d144d', 'Retired')
            : t('auto.web.accounts.CodebaseCards.75b1c8c1b7', 'Live')}
        </span>
      </div>

      {row.stack && (
        <p data-stack className="-mt-1 text-caption text-body [overflow-wrap:anywhere]">
          {row.stack}
        </p>
      )}
      {facts.length > 0 && (
        <p data-facts className="text-caption text-body-strong [overflow-wrap:anywhere]">
          {facts.join(' · ')}
        </p>
      )}

      {g.repo.hidden && (
        <p className="text-body-sm text-body italic">
          {t('auto.web.accounts.CodebaseCards.65db9e7409', 'Hidden: it looked like a secret.')}
        </p>
      )}
      {g.repo.url && (
        <div data-repo className="relative z-10 flex min-w-0 items-center gap-1">
          {web ? (
            <a
              href={g.repo.url}
              target="_blank"
              rel="noreferrer noopener"
              title={g.repo.url}
              className={cn(
                'relative inline-flex min-h-8 min-w-0 max-w-full items-center gap-1 text-body-sm text-body-strong underline underline-offset-2',
                touch44
              )}
            >
              <span className="min-w-0 truncate">{shortAddress(g.repo.url)}</span>
              <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
              <span className="sr-only">
                {' '}
                {t('auto.web.accounts.CodebaseCards.c6e41614e3', '(opens in a new tab)')}
              </span>
            </a>
          ) : (
            <span className="min-w-0 truncate text-body-sm text-body-strong">{g.repo.url}</span>
          )}
          <CopyButton
            text={g.repo.url}
            label={t(
              'auto.web.accounts.CodebaseCards.3725144fc3',
              'Copy the repository address of {{value0}}',
              { value0: row.name }
            )}
            className="ml-auto shrink-0"
          />
        </div>
      )}

      {missing.length > 0 && (
        <button
          type="button"
          data-add
          onClick={() => actions.add(row)}
          className={cn(
            'focus-inset relative z-10 inline-flex min-h-8 w-full items-start gap-1.5 rounded-md border border-dashed border-hairline-control px-2.5 py-1.5 text-left text-body-sm text-body',
            touch44
          )}
        >
          <PlusIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          <span className="[overflow-wrap:anywhere]">
            {t('auto.web.accounts.CodebaseCards.93309c1e59', 'Add')}
            {listWords(missing.map((m) => m.label.toLowerCase()))}
          </span>
        </button>
      )}

      <div data-chips className="flex flex-wrap gap-2">
        {g.tabs.map((chip) => (
          <Chip key={chip.id} tab={chip} onOpen={() => actions.open(row, chip.id)} />
        ))}
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 text-caption text-body">
        <span className="inline-flex items-center gap-2">
          <ProgressBar
            value={g.total === 0 ? 0 : g.filled / g.total}
            label={filledWords(g)}
            className="w-12"
          />
          {/* The bar already says it to a screen reader (its label is these words); the words are for the eye. */}
          <span data-filled aria-hidden>
            {filledWords(g)}
          </span>
        </span>
        {row.updatedAt && (
          <span>
            {t('auto.web.accounts.CodebaseCards.a656d67a98', 'Updated')}
            {dateWords(row.updatedAt)}
          </span>
        )}
      </div>
    </li>
  )
}

/** The cards, in the order given. Their columns follow the width of the area they sit in (one, two, three), not the device. */
export function CodebaseCards({
  rows,
  five,
  actions
}: {
  rows: readonly CodebaseRow[]
  five: boolean
  actions: CardActions
}) {
  const t = useTranslate()
  return (
    <div data-accounts-list data-layout="cards" className="@container">
      <ul
        aria-label={t('auto.web.accounts.CodebaseCards.209cff262a', 'Codebases')}
        className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @4xl:grid-cols-3"
      >
        {rows.map((r) => (
          <Card key={r.id} row={r} five={five} actions={actions} />
        ))}
      </ul>
    </div>
  )
}
