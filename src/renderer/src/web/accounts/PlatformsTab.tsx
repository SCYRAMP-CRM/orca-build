import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from './nav'
import {
  DatabaseIcon,
  KeyRoundIcon,
  MailIcon,
  PhoneIcon,
  PlusIcon,
  RefreshCwIcon,
  SearchIcon,
  UnplugIcon,
  XIcon
} from 'lucide-react'
import { IdCardIcon } from './icons'
import { toast } from './ui/sonner'
import { Notice } from './ui/notice'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Skeleton } from './ui/skeleton'
import { cn } from './class-names'
import { sortRows, type SortState } from '../../../../shared/accounts-tabs/accounts-table'
import { authenticatorWords } from '../../../../shared/accounts-tabs/authenticator'
import type { CodebaseImportReport } from '../../../../shared/accounts-tabs/codebase-accounts'
import type { NotConnected } from '../../../../shared/accounts-tabs/email-accounts'
import {
  DEFAULT_PER_PAGE,
  NO_PLATFORM_FILTERS,
  PART_LABEL,
  PER_PAGE_CHOICES,
  QUICK_FILTERS,
  filterPlatformRows,
  pagePlan,
  platformChoices,
  platformFiltersOn,
  type PlatformAccountRow
} from '../../../../shared/accounts-tabs/platform-accounts'
import { CodebaseImportPanel } from './CodebaseImportPanel'
import { DataTable, type Column } from './DataTable'
import { DisabledRows } from './DisabledRows'
import { EnableButton } from './DisableControls'
import { PlatformModal } from './PlatformModal'
import { PlatformEditModal } from './PlatformEditModal'
import { PlatformAddModal } from './PlatformAddModal'
import { enablePlatform } from './platform-edit-data'
import { usePlatforms } from './platforms-data'
import { useShowDisabled } from './disabled-view'
import { humanOnly, onHuman } from './human-guard'
import { ShowDisabledSwitch } from './ShowDisabledSwitch'
import {
  PASSWORD_STATE_WORDS,
  type PasswordState
} from '../../../../shared/accounts-tabs/platform-password'

/** The Password column sorts by what the row holds: none, then "on the CRM only", then disabled, then stored here. */
const PASSWORD_ORDER: PasswordState[] = ['none', 'crm-only', 'disabled', 'stored']

const TITLES: Record<NotConnected, string> = {
  'needs-update': 'The database needs an update',
  'not-set-up': 'Not connected to the new database yet',
  'package-missing': 'The database connector is not installed yet',
  login: 'The new database refused the login',
  unreachable: "Can't reach the new database",
  'no-tables': 'The account tables are not in the new database yet'
}

const dash = <span className="text-body">—</span>
const Badge = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span
    className={cn(
      'inline-flex items-center whitespace-nowrap rounded-pill bg-surface-strong px-2 py-0.5 text-caption text-body-strong',
      className
    )}
  >
    {children}
  </span>
)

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

const COLUMNS: Column<PlatformAccountRow>[] = [
  {
    key: 'authenticator',
    label: 'Authenticator',
    sort: (r) => authenticatorWords(r),
    render: (r) => authenticatorWords(r),
    cell: 'min-w-[14rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'type',
    label: 'Type',
    sort: (r) => r.accountType,
    render: (r) =>
      r.accountType ? (
        <Badge>
          {r.accountType}
          {r.accountTypeDisabled ? ' (disabled)' : ''}
        </Badge>
      ) : (
        dash
      ),
    cell: 'whitespace-nowrap'
  },
  {
    key: 'platform',
    label: 'Platform',
    sort: (r) => r.platformName,
    render: (r) => (
      <Badge className="border border-hairline bg-transparent">{r.platformName}</Badge>
    ),
    cell: 'whitespace-nowrap'
  },
  {
    key: 'name',
    label: 'Name',
    sort: (r) => r.name,
    render: (r) =>
      r.name ? (
        <span className="font-medium text-ink [overflow-wrap:anywhere]">{r.name}</span>
      ) : (
        dash
      ),
    card: 'hide',
    cell: 'min-w-[8rem]'
  },
  {
    key: 'description',
    label: 'Description',
    sort: (r) => r.description,
    render: (r) =>
      r.descriptionHidden ? (
        <span className="text-body italic">Not shown: it looked like a password or a key.</span>
      ) : r.description ? (
        <span data-row-description className="line-clamp-2 [overflow-wrap:anywhere]">
          {r.description}
        </span>
      ) : (
        dash
      ),
    cell: 'min-w-[14rem]'
  },
  {
    key: 'email',
    label: 'Email',
    sort: (r) => r.signInEmail,
    render: (r) =>
      r.signInEmail ? (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {r.emailId ? (
            <Link
              to={`/accounts?row=${encodeURIComponent(r.emailId)}`}
              data-email-link
              className="inline-flex max-w-full items-center gap-1 text-ink underline underline-offset-2 [overflow-wrap:anywhere] pointer-coarse:min-h-11"
            >
              <MailIcon aria-hidden className="size-3.5 shrink-0" />
              {r.signInEmail}
              <span className="sr-only"> (shows it on the Email tab)</span>
            </Link>
          ) : (
            <span className="[overflow-wrap:anywhere]">{r.signInEmail}</span>
          )}
          {!r.inEmails && <Badge>Not in Emails</Badge>}
          {r.emailDisabled && <Badge>Disabled in Emails</Badge>}
          {r.disabled && <Badge>Disabled</Badge>}
        </span>
      ) : (
        dash
      ),
    cell: 'min-w-[14rem]'
  },
  {
    key: 'password',
    label: 'Password',
    sort: (r) => PASSWORD_ORDER.indexOf(r.passwordState),
    render: (r) =>
      r.passwordState === 'none' ? (
        dash
      ) : (
        <span className="inline-flex items-start gap-1.5" data-password-state={r.passwordState}>
          <KeyRoundIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {PASSWORD_STATE_WORDS[r.passwordState]}
          <span className="sr-only"> (the password is not shown in this list)</span>
        </span>
      ),
    cell: 'min-w-[9rem]'
  },
  {
    key: 'phone',
    label: 'Phone',
    sort: (r) => r.phone,
    render: (r) =>
      r.phone ? (
        <span className="flex flex-col gap-0.5">
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <PhoneIcon aria-hidden className="size-3.5 shrink-0" />
              {r.phone}
            </span>
            {!r.contactLinked && <Badge>Not in Contacts</Badge>}
            {r.contactDisabled && <Badge>Contact disabled</Badge>}
          </span>
          {r.contactName && <span className="text-caption text-body">{r.contactName}</span>}
        </span>
      ) : (
        dash
      ),
    cell: 'min-w-[10rem]'
  },
  {
    key: 'codebases',
    label: 'Codebases',
    sort: (r) => r.codebases.length,
    render: (r) =>
      r.codebases.length === 0 ? (
        dash
      ) : (
        <ul aria-label="Codebases" className="flex flex-wrap gap-1">
          {r.codebases.map((c) => (
            <li key={c.name} title={c.name} className="max-w-full min-w-0">
              <Badge className="max-w-full gap-1">
                <span className="min-w-0 truncate">{c.name}</span>
                {c.parts.map((p) => (
                  <span
                    key={p}
                    className="shrink-0 rounded bg-canvas px-1 text-[10px] font-semibold"
                  >
                    {PART_LABEL[p]}
                  </span>
                ))}
              </Badge>
            </li>
          ))}
        </ul>
      ),
    cell: 'min-w-[10rem]'
  }
]

export function PlatformsTab() {
  const showDisabled = useShowDisabled('accounts')
  const { data, reload, refresh } = usePlatforms(showDisabled)
  const [report, setReport] = useState<CodebaseImportReport | null>(null)
  const [filters, setFilters] = useState(NO_PLATFORM_FILTERS)
  const [sort, setSort] = useState<SortState>({ key: 'platform', dir: 'asc' })
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE)
  // The page number belongs to the filters, the page size and the sort it was chosen under: change any of them and it is page 1 again (as on the CRM page).
  const signature = JSON.stringify([filters, perPage, sort])
  const [paging, setPaging] = useState({ signature: '', page: 1 })
  const page = paging.signature === signature ? paging.page : 1
  const setPage = (p: number) => setPaging({ signature, page: p })
  const [openParams] = useSearchParams()
  const [openId, setOpenId] = useState<string | null>(openParams.get('open'))
  // Accounts edit slice: the edit modal over the details modal (null: closed).
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  // The table holds the LIVE accounts; the disabled ones (only with "Show disabled") are listed apart under it, each with Enable.
  const everything = useMemo(
    () => (data.loading || !data.ok || !data.connected ? [] : data.accounts),
    [data]
  )
  const all = useMemo(() => everything.filter((r) => !r.disabled), [everything])
  const off = useMemo(() => everything.filter((r) => r.disabled), [everything])
  const choices = useMemo(() => platformChoices(all), [all])
  const filtered = useMemo(() => filterPlatformRows(all, filters), [all, filters])

  if (data.loading) {
    return (
      <div role="status" aria-label="Loading the accounts" className="flex flex-col gap-2">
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
            ? 'Only for the owner'
            : data.why === 'down'
              ? "Can't reach the main PC"
              : "Couldn't load the accounts"
        }
        detail={data.message}
      >
        {data.why !== 'owner' && (
          <Button variant="secondary" onClick={reload}>
            Try again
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
            Check again
          </Button>
        </Notice>
        <CodebaseImportPanel report={report} onReport={setReport} onCopied={refresh} />
      </>
    )
  }

  const set = (patch: Partial<typeof filters>) => setFilters((f) => ({ ...f, ...patch }))
  const on = platformFiltersOn(filters)
  const plan = pagePlan(filtered.length, page, perPage)
  // The page is sorted before it is cut, so a sort reorders the whole list, not only the rows on view: the table sorts what it is given, so the cut is made on the sorted rows here.
  const sorted = sortedFor(filtered, sort)
  const shown = sorted.slice((plan.page - 1) * perPage, plan.page * perPage)
  // Enable brings a disabled account back exactly as it was; the list is asked again without the loading state.
  const enable = async (id: string) => {
    try {
      await enablePlatform(id)
      toast.success('Account enabled.')
      refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div data-platforms-tab>
      <div className="flex flex-wrap items-center gap-3">
        <ShowDisabledSwitch surface="accounts" />
        <p className="min-w-36 flex-1 text-body-sm text-body-strong" role="status">
          {all.length === 0
            ? 'No accounts yet.'
            : `${filtered.length} account${filtered.length === 1 ? '' : 's'}${on ? ` of ${all.length}` : ''}${showDisabled && off.length > 0 ? `, ${off.length} disabled` : ''}`}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Check the list again"
          title="Check again"
          onClick={reload}
        >
          <RefreshCwIcon />
        </Button>
      </div>

      {/* The CRM Accounts page's filters, as they are there. */}
      <div className="mt-3 flex justify-end">
        <Button {...humanOnly} onClick={onHuman(() => setAdding(true))}>
          <PlusIcon aria-hidden />
          Add account
        </Button>
      </div>
      <div
        data-platform-filters
        className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="relative min-w-0 sm:col-span-2 lg:col-span-4">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-body"
          />
          <Input
            type="search"
            aria-label="Search the accounts"
            placeholder="Name, type, platform, email, phone, codebase…"
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            className="pl-9"
          />
        </div>
        <Select label="Type" value={filters.type} onChange={(type) => set({ type })}>
          <option value="all">All Types</option>
          <option value="none">No type</option>
          {choices.types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
        <Select
          label="Platform"
          value={filters.platform}
          onChange={(platform) => set({ platform })}
        >
          <option value="all">All Platforms</option>
          {choices.platforms.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
        <Select
          label="Codebase"
          value={filters.codebase}
          onChange={(codebase) => set({ codebase })}
        >
          <option value="all">All Codebases</option>
          <option value="none">No codebase</option>
          {choices.codebases.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        {on && (
          <Button
            variant="ghost"
            className="justify-self-start self-end"
            onClick={() => setFilters((f) => ({ ...NO_PLATFORM_FILTERS, tab: f.tab }))}
          >
            <XIcon aria-hidden />
            Clear filters
          </Button>
        )}
      </div>

      <div
        data-quick-filters
        role="group"
        aria-label="Quick filters"
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <span className="text-body-sm text-body">Quick filters</span>
        {QUICK_FILTERS.map((q) => (
          <Button
            key={q.value}
            type="button"
            size="sm"
            className="pointer-coarse:h-11"
            variant={filters.gap === q.value ? 'primary' : 'secondary'}
            data-quick={q.value}
            aria-pressed={filters.gap === q.value}
            title={q.title}
            onClick={() => set({ gap: filters.gap === q.value ? '' : q.value })}
          >
            {q.label}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          className="pointer-coarse:h-11"
          variant={filters.noAuthenticator ? 'primary' : 'secondary'}
          data-quick="no-authenticator"
          aria-pressed={filters.noAuthenticator}
          title="Accounts with no authenticator recorded"
          onClick={() => set({ noAuthenticator: !filters.noAuthenticator })}
        >
          No authenticator
        </Button>
        {filters.gap !== '' && (
          <Button type="button" size="sm" variant="ghost" onClick={() => set({ gap: '' })}>
            Show all again
          </Button>
        )}
      </div>

      {all.length === 0 ? (
        <Notice
          icon={IdCardIcon}
          title="No accounts yet"
          detail="The new database is connected and its tables are empty. Use the copy below to bring the CRM's accounts in."
          className="py-8"
        />
      ) : filtered.length === 0 ? (
        <p className="mt-4 text-body-sm text-body" role="status">
          Nothing matches these filters.
        </p>
      ) : (
        <>
          <div
            data-pager
            className="mt-3 flex flex-wrap items-center justify-between gap-2 text-body-sm text-body"
          >
            <label className="flex items-center gap-2">
              Rows per page
              <select
                value={perPage}
                onChange={(e) => setPerPage(Number(e.target.value))}
                className="h-9 rounded-md border border-hairline-control bg-surface-card px-2 text-body-sm text-body-strong pointer-coarse:h-11"
              >
                {PER_PAGE_CHOICES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <span role="status">
              {plan.from}–{plan.to} of {filtered.length}
            </span>
            {plan.pages > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page <= 1}
                  onClick={() => setPage(1)}
                >
                  First
                </Button>
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page <= 1}
                  onClick={() => setPage(plan.page - 1)}
                >
                  Prev
                </Button>
                <span className="px-2">
                  {plan.page} / {plan.pages}
                </span>
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page >= plan.pages}
                  onClick={() => setPage(plan.page + 1)}
                >
                  Next
                </Button>
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page >= plan.pages}
                  onClick={() => setPage(plan.pages)}
                >
                  Last
                </Button>
              </div>
            )}
          </div>
          <div className="mt-2">
            <DataTable
              label="Accounts"
              rows={shown}
              columns={COLUMNS}
              rowKey={(r) => r.id}
              sort={sort}
              onSort={setSort}
              presorted
              onOpen={(r) => setOpenId(r.id)}
              onEdit={(r) => {
                setOpenId(r.id)
                setEditing(true)
              }}
              editLabel={(r) => `Edit ${r.name ?? r.signInEmail ?? r.platformName}`}
              title={(r) =>
                r.accountType ? (
                  <Badge>
                    {r.accountType}
                    {r.accountTypeDisabled ? ' (disabled)' : ''}
                  </Badge>
                ) : (
                  dash
                )
              }
              cardTitle={(r) => r.name ?? r.signInEmail ?? r.platformName}
              badge={(r) => (
                <>
                  <span>{r.platformName}</span>
                  <span aria-hidden>·</span>
                  <span>{r.disabled ? 'Disabled' : 'Active'}</span>
                </>
              )}
              copyText={(r) => r.signInEmail}
              copyLabel={(r) => `Copy the email ${r.signInEmail ?? ''}`}
              dim={(r) => r.disabled}
            />
          </div>
        </>
      )}

      <DisabledRows
        on={showDisabled}
        label="Disabled accounts"
        items={off.map((r) => ({
          id: r.id,
          name: r.name ?? r.signInEmail ?? r.platformName,
          kind: r.platformName,
          at: r.disabledAt ?? null
        }))}
        action={(i) => (
          <EnableButton label={`Enable ${i.name}`} onConfirm={() => void enable(i.id)} />
        )}
      />

      <PlatformModal
        account={all.find((r) => r.id === openId) ?? null}
        onClose={() => setOpenId(null)}
        onEdit={() => setEditing(true)}
      />
      <PlatformAddModal open={adding} onClose={() => setAdding(false)} onChanged={refresh} />
      {editing && all.find((r) => r.id === openId) && (
        <PlatformEditModal
          account={all.find((r) => r.id === openId) ?? null}
          onClose={() => setEditing(false)}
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

function sortedFor(rows: PlatformAccountRow[], sort: SortState): PlatformAccountRow[] {
  const col = COLUMNS.find((c) => c.key === sort.key && c.sort)
  return col?.sort ? sortRows(rows, col.sort, sort.dir) : rows
}
