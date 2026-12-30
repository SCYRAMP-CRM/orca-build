import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from './nav'
import {
  DatabaseIcon,
  ExternalLinkIcon,
  GitBranchIcon,
  RefreshCwIcon,
  SearchIcon,
  SlidersHorizontalIcon,
  UnplugIcon,
  XIcon,
  PlusIcon
} from 'lucide-react'
import { Notice } from './ui/notice'
import { SegmentedControl } from './ui/segmented-control'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Skeleton } from './ui/skeleton'
import { cn } from './class-names'
import { dateWords, type SortState } from '../../../../shared/accounts-tabs/accounts-table'
import {
  CODEBASE_STATUS_FILTERS,
  NO_CODEBASE_FILTERS,
  codebaseFiltersOn,
  filterChoices,
  filterCodebases,
  type CodebaseImportReport,
  type CodebaseRow,
  type CodebaseStatusFilter
} from '../../../../shared/accounts-tabs/codebase-accounts'
import {
  CARD_SORTS,
  isCardSort,
  sortCards,
  type CardSort
} from '../../../../shared/accounts-tabs/codebase-glance'
import type { NotConnected } from '../../../../shared/accounts-tabs/email-accounts'
import { CodebaseCards } from './CodebaseCards'
import { CodebaseImportPanel } from './CodebaseImportPanel'
import { CodebaseModal } from './CodebaseModal'
import { CodebaseEditModal } from './CodebaseEditModal'
import { CodebaseAddModal } from './CodebaseAddModal'
import { useCodebases } from './codebases-data'
import {
  CODEBASE_LIST_MODES,
  setCodebaseListMode,
  useCodebaseListMode,
  type CodebaseListMode
} from './codebase-list-mode'
import { useFiveCodebaseTabs } from './codebase-tabs-mode'
import { DataTable, type Column } from './DataTable'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

// filters as the CRM page (search, Status, Owner, Product / Service, Stack contains), the same list component as the Email tab (a table where the area is wide, a card per codebase on a phone), and a
// row opens that codebase in a modal over the whole page (CodebaseModal.tsx). It never shows a .env or a password: the copy does not hold one (only that one exists).
// tap to open, a chip to open at a tab, a gentle "Add ..." instead of dashes) and the table above is kept as a setting (Settings > Pages > "Codebases as", and the switch on this tab; codebase-list-mode.ts).
// On a phone the three secondary filters (and the card sort) fold behind one "Filters" button, so the first screen is the list and not a pile of fields.

const TITLES: Record<NotConnected, string> = {
  'needs-update': 'The database needs an update',
  'not-set-up': 'Not connected to the new database yet',
  'package-missing': 'The database connector is not installed yet',
  login: 'The new database refused the login',
  unreachable: "Can't reach the new database",
  'no-tables': 'The codebase tables are not in the new database yet'
}

const dash = <span className="text-body">—</span>

function Select({
  label,
  value,
  onChange,
  children
}: {
  label: string
  value: string
  onChange: (v: string) => void
  children: ReactNode
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
      {label}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-2 text-body-sm text-body-strong pointer-coarse:h-11 pointer-coarse:text-body-md"
      >
        {children}
      </select>
    </label>
  )
}

function CardSortSelect({
  value,
  onChange,
  className
}: {
  value: CardSort
  onChange: (v: CardSort) => void
  className?: string
}) {
  const t = useTranslate()
  return (
    <label className={cn('flex min-w-0 items-center gap-2 text-caption text-body', className)}>
      {t('auto.web.accounts.CodebasesTab.9ec50c38eb', 'Sort')}
      <select
        data-card-sort
        value={value}
        onChange={(e) => onChange(isCardSort(e.target.value) ? e.target.value : 'name')}
        className="h-9 min-w-0 flex-1 rounded-md border border-hairline-control bg-surface-card px-2 text-body-sm text-body-strong pointer-coarse:h-11 pointer-coarse:text-body-md"
      >
        {CARD_SORTS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

const repoShort = (u: string) => u.replace(/^https?:\/\//i, '').replace(/\.git$/, '')

const COLUMNS: Column<CodebaseRow>[] = [
  {
    key: 'name',
    label: translate('auto.web.accounts.CodebasesTab.e22d490517', 'Name'),
    sort: (r) => r.name,
    render: (r) => r.name,
    card: 'hide',
    cell: 'min-w-[12rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'status',
    label: translate('auto.web.accounts.CodebasesTab.08032f5b99', 'Status'),
    sort: (r) => r.retired,
    render: (r) => (r.retired ? 'Retired' : 'Live'),
    card: 'hide',
    cell: 'whitespace-nowrap'
  },
  {
    key: 'stack',
    label: translate('auto.web.accounts.CodebasesTab.f177346ed1', 'Stack'),
    sort: (r) => r.stack,
    render: (r) => r.stack ?? dash,
    cell: 'min-w-[8rem]'
  },
  {
    key: 'repo',
    label: translate('auto.web.accounts.CodebasesTab.a95fedc7ae', 'Repository'),
    sort: (r) => r.repoUrl,
    render: (r) =>
      r.repoHidden ? (
        <span className="text-body italic">
          {translate(
            'auto.web.accounts.CodebasesTab.a1598e92b0',
            'Hidden: it looked like a secret.'
          )}
        </span>
      ) : r.repoUrl ? (
        /^https?:\/\//i.test(r.repoUrl) ? (
          <a
            href={r.repoUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex max-w-full items-center gap-1 text-body-strong underline underline-offset-2 [overflow-wrap:anywhere] sm:max-w-[18rem] pointer-coarse:min-h-11"
          >
            <span className="min-w-0 truncate">{repoShort(r.repoUrl)}</span>
            <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
            <span className="sr-only">
              {' '}
              {translate('auto.web.accounts.CodebasesTab.a13c175866', '(opens in a new tab)')}
            </span>
          </a>
        ) : (
          <span className="[overflow-wrap:anywhere]">{r.repoUrl}</span>
        )
      ) : (
        dash
      ),
    cell: 'min-w-[12rem]'
  },
  {
    key: 'owner',
    label: translate('auto.web.accounts.CodebasesTab.f9b4be27b3', 'Owner'),
    sort: (r) => r.owner,
    render: (r) => r.owner ?? dash,
    cell: 'whitespace-nowrap'
  },
  {
    key: 'services',
    label: translate('auto.web.accounts.CodebasesTab.fccda37a8f', 'Product / Service'),
    sort: (r) => r.services.join(', '),
    render: (r) => (r.services.length ? r.services.join(', ') : dash),
    cell: 'min-w-[8rem]'
  },
  {
    key: 'details',
    label: translate('auto.web.accounts.CodebasesTab.83fc04211c', 'Details'),
    sort: (r) => r.details.length,
    render: (r) => r.details.length,
    cell: 'text-right tabular-nums'
  },
  {
    key: 'platforms',
    label: translate('auto.web.accounts.CodebasesTab.0529a6a442', 'Platform accounts'),
    sort: (r) => r.platforms.length,
    render: (r) => r.platforms.length,
    cell: 'text-right tabular-nums'
  },
  {
    key: 'updated',
    label: translate('auto.web.accounts.CodebasesTab.5f6b337a6c', 'Updated'),
    sort: (r) => r.updatedAt,
    render: (r) => dateWords(r.updatedAt),
    cell: 'whitespace-nowrap'
  }
]

export function CodebasesTab() {
  const t = useTranslate()
  const { data, reload, refresh } = useCodebases()
  const [report, setReport] = useState<CodebaseImportReport | null>(null)
  const [filters, setFilters] = useState(NO_CODEBASE_FILTERS)
  const [sort, setSort] = useState<SortState>({ key: 'name', dir: 'asc' })
  // A link from another tab (an account's codebase) names one to open at once.
  const [params] = useSearchParams()
  const [openId, setOpenIdRaw] = useState<string | null>(params.get('open'))
  // Codebase details slice: the edit form over the codebase window (false: closed).
  const [editing, setEditing] = useState(false)
  // Add codebase: the add form (false: closed).
  const [adding, setAdding] = useState(false)
  // closing it leaves no window behind), and whether the folded filters of a phone are open. Choosing a codebase any other way (a table row, a link, closing) forgets the tab: setOpenId is the one setter
  // and it clears it; only a chip opens at a tab (openAt), so a row opened later always starts at the first tab.
  const mode = useCodebaseListMode()
  const five = useFiveCodebaseTabs()
  const [cardSort, setCardSort] = useState<CardSort>('name')
  const [openTab, setOpenTab] = useState<string | null>(null)
  const [editFromCard, setEditFromCard] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const setOpenId = (id: string | null) => {
    setOpenIdRaw(id)
    setOpenTab(null)
  }
  const openAt = (id: string, tab: string | null) => {
    setOpenIdRaw(id)
    setOpenTab(tab)
  }
  const all = useMemo(
    () => (data.loading || !data.ok || !data.connected ? [] : data.codebases),
    [data]
  )
  const choices = useMemo(() => filterChoices(all), [all])

  if (data.loading) {
    return (
      <div
        role="status"
        aria-label={t('auto.web.accounts.CodebasesTab.33c097b399', 'Loading the codebases')}
        className="flex flex-col gap-2"
      >
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-lg" />
        ))}
      </div>
    )
  }
  if (!data.ok) {
    return (
      <Notice
        icon={UnplugIcon}
        tone="error"
        title={
          data.why === 'owner'
            ? t('auto.web.accounts.CodebasesTab.d09c12706e', 'Only for the owner')
            : data.why === 'down'
              ? t('auto.web.accounts.CodebasesTab.e54310ef9a', "Can't reach the main PC")
              : t('auto.web.accounts.CodebasesTab.5c59a4f550', "Couldn't load the codebases")
        }
        detail={data.message}
      >
        {data.why !== 'owner' && (
          <Button variant="secondary" onClick={reload}>
            {t('auto.web.accounts.CodebasesTab.b1578ae2d5', 'Try again')}
          </Button>
        )}
      </Notice>
    )
  }
  if (!data.connected) {
    return (
      <>
        <Notice icon={DatabaseIcon} title={TITLES[data.reason]} detail={data.message}>
          <Button variant="secondary" onClick={reload}>
            {t('auto.web.accounts.CodebasesTab.a08d2ae632', 'Check again')}
          </Button>
        </Notice>
        <CodebaseImportPanel report={report} onReport={setReport} onCopied={refresh} />
      </>
    )
  }

  const shown = filterCodebases(all, filters)
  const filtering = codebaseFiltersOn(filters)
  const retired = all.filter((r) => r.retired).length
  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }))
  // What the folded part of a phone's filters holds that is not at its start (shown on the "Filters" button, so a hidden choice is never forgotten).
  const foldedOn = [
    filters.owner !== 'all',
    filters.service !== 'all',
    filters.stack.trim() !== '',
    mode === 'cards' && cardSort !== 'name'
  ].filter(Boolean).length
  // The edit form closing: opened from a card's "Add ...", it was the only window, so no window is left behind.
  const closeEdit = () => {
    setEditing(false)
    if (editFromCard) {
      setEditFromCard(false)
      setOpenId(null)
    }
  }

  return (
    <div data-codebases-tab data-list-mode={mode}>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-body-sm text-body-strong" role="status">
          {all.length === 0
            ? t('auto.web.accounts.CodebasesTab.27d0ec2034', 'No codebases yet.')
            : t(
                'auto.web.accounts.CodebasesTab.40baf6b45c',
                '{{value0}} codebase{{value1}}{{value2}}',
                {
                  value0: filtering ? `${shown.length} of ${all.length}` : all.length,
                  value1: all.length === 1 ? '' : 's',
                  value2: retired ? `, ${retired} retired` : ''
                }
              )}
        </p>
        {mode === 'cards' && (
          <CardSortSelect value={cardSort} onChange={setCardSort} className="max-sm:hidden" />
        )}
        <SegmentedControl<CodebaseListMode>
          label={t('auto.web.accounts.CodebasesTab.bc6a2ec34b', 'Show the codebases as')}
          value={mode}
          onChange={setCodebaseListMode}
          options={CODEBASE_LIST_MODES.map((o) => ({ value: o.value, label: o.label }))}
          className="max-sm:hidden"
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('auto.web.accounts.CodebasesTab.83ebf770fe', 'Check the list again')}
          title={t('auto.web.accounts.CodebasesTab.a08d2ae632', 'Check again')}
          onClick={reload}
        >
          <RefreshCwIcon />
        </Button>
      </div>

      {/* The CRM Codebases page's filters, as they are there. */}
      <div
        data-codebase-filters
        className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="relative min-w-0 sm:col-span-2 lg:col-span-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-body"
          />
          <Input
            type="search"
            aria-label={t('auto.web.accounts.CodebasesTab.4bcbe3fcc3', 'Search the codebases')}
            placeholder={t('auto.web.accounts.CodebasesTab.20bf81e4cc', 'Name, repo, path, owner…')}
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            className="pl-9"
          />
        </div>
        <Button onClick={() => setAdding(true)}>
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.CodebasesTab.6630980aaa', 'Add codebase')}
        </Button>
        <div className="flex items-center gap-2 sm:contents">
          <SegmentedControl<CodebaseStatusFilter>
            label={t('auto.web.accounts.CodebasesTab.08032f5b99', 'Status')}
            value={filters.status}
            onChange={(status) => set({ status })}
            options={CODEBASE_STATUS_FILTERS.map((o) => ({ value: o.value, label: o.label }))}
            className="sm:self-end"
          />
          <Button
            variant="secondary"
            data-more-filters
            aria-expanded={moreOpen}
            aria-controls="codebase-more-filters"
            onClick={() => setMoreOpen((o) => !o)}
            className="min-w-0 flex-1 sm:hidden"
          >
            <SlidersHorizontalIcon aria-hidden />
            {t('auto.web.accounts.CodebasesTab.080e98c76c', 'Filters')}
            {foldedOn > 0 ? ` (${foldedOn})` : ''}
          </Button>
        </div>
        {/* The other filters (and, on a phone, the card order) fold away on a phone and are always there from 640 px (contents: they stay cells of the grid). */}
        <div
          id="codebase-more-filters"
          data-more-filters-region
          className={cn('contents', !moreOpen && 'max-sm:hidden')}
        >
          {mode === 'cards' && (
            <CardSortSelect value={cardSort} onChange={setCardSort} className="sm:hidden" />
          )}
          <Select
            label={t('auto.web.accounts.CodebasesTab.f9b4be27b3', 'Owner')}
            value={filters.owner}
            onChange={(owner) => set({ owner })}
          >
            <option value="all">{t('auto.web.accounts.CodebasesTab.f873bcd50f', 'Anyone')}</option>
            <option value="none">
              {t('auto.web.accounts.CodebasesTab.88aa31a44d', 'Nobody yet')}
            </option>
            {choices.owners.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
          <Select
            label={t('auto.web.accounts.CodebasesTab.fccda37a8f', 'Product / Service')}
            value={filters.service}
            onChange={(service) => set({ service })}
          >
            <option value="all">{t('auto.web.accounts.CodebasesTab.57009610ec', 'Any')}</option>
            <option value="none">
              {t('auto.web.accounts.CodebasesTab.f8315378cd', 'Shared tooling')}
            </option>
            {choices.services.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
          <div className="min-w-0 sm:col-span-2 lg:col-span-2">
            <Input
              type="search"
              aria-label={t('auto.web.accounts.CodebasesTab.30ff1a241a', 'Stack contains')}
              placeholder={t(
                'auto.web.accounts.CodebasesTab.1a74a5a770',
                'Stack contains: Next.js, Postgres…'
              )}
              value={filters.stack}
              onChange={(e) => set({ stack: e.target.value })}
            />
          </div>
        </div>
        {filtering && (
          <Button
            variant="ghost"
            className="justify-self-start"
            onClick={() => setFilters(NO_CODEBASE_FILTERS)}
          >
            <XIcon aria-hidden />
            {t('auto.web.accounts.CodebasesTab.afdb495980', 'Clear filters')}
          </Button>
        )}
      </div>

      {all.length === 0 ? (
        <Notice
          icon={GitBranchIcon}
          title={t('auto.web.accounts.CodebasesTab.04ca811f0e', 'No codebases yet')}
          detail="The new database is connected and its tables are empty. Use the copy below to bring the CRM's codebases in."
          className="py-8"
        />
      ) : shown.length === 0 ? (
        <p className="mt-4 text-body-sm text-body" role="status">
          {t('auto.web.accounts.CodebasesTab.57cb2cf039', 'Nothing matches these filters.')}
          {filters.status === 'live'
            ? t(
                'auto.web.accounts.CodebasesTab.1d81e346a6',
                'Widen Status to include the retired ones.'
              )
            : ''}
        </p>
      ) : mode === 'cards' ? (
        <div className="mt-3">
          <CodebaseCards
            rows={sortCards(shown, cardSort)}
            five={five}
            actions={{
              // A card opens the codebase (at a tab, when a chip was pressed); its "Add ..." opens the edit form alone.
              open: (r, tab) => openAt(r.id, tab ?? null),
              add: (r) => {
                setEditFromCard(true)
                setEditing(true)
                setOpenId(r.id)
              }
            }}
          />
        </div>
      ) : (
        <div className="mt-3">
          <DataTable
            label={t('auto.web.accounts.CodebasesTab.106f680e8f', 'Codebases')}
            rows={shown}
            columns={COLUMNS}
            rowKey={(r) => r.id}
            sort={sort}
            onSort={setSort}
            onOpen={(r) => setOpenId(r.id)}
            title={(r) => r.name}
            badge={(r) => (
              <>
                <span>
                  {r.retired
                    ? t('auto.web.accounts.CodebasesTab.75c6238e82', 'Retired')
                    : t('auto.web.accounts.CodebasesTab.5e10673f16', 'Live')}
                </span>
                {r.stack && (
                  <>
                    <span aria-hidden>·</span>
                    <span>{r.stack}</span>
                  </>
                )}
              </>
            )}
            copyText={(r) => r.repoUrl}
            copyLabel={(r) => `Copy the repository address of ${r.name}`}
            dim={(r) => r.retired}
          />
        </div>
      )}

      {adding && <CodebaseAddModal onClose={() => setAdding(false)} onChanged={reload} />}
      <CodebaseModal
        codebase={editFromCard ? null : (all.find((r) => r.id === openId) ?? null)}
        onClose={() => setOpenId(null)}
        onEdit={() => setEditing(true)}
        tab={openTab}
      />
      {editing && all.find((r) => r.id === openId) && (
        <CodebaseEditModal
          codebase={all.find((r) => r.id === openId) ?? null}
          onClose={closeEdit}
          onChanged={() => {
            setOpenId(null)
            reload()
          }}
        />
      )}
      <CodebaseImportPanel report={report} onReport={setReport} onCopied={refresh} />
    </div>
  )
}
