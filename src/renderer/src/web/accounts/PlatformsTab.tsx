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
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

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
    label: translate('auto.web.accounts.PlatformsTab.d65da0a6b2', 'Authenticator'),
    sort: (r) => authenticatorWords(r),
    render: (r) => authenticatorWords(r),
    cell: 'min-w-[14rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'type',
    label: translate('auto.web.accounts.PlatformsTab.ffa699a5cf', 'Type'),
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
    label: translate('auto.web.accounts.PlatformsTab.81e12ebf20', 'Platform'),
    sort: (r) => r.platformName,
    render: (r) => (
      <Badge className="border border-hairline bg-transparent">{r.platformName}</Badge>
    ),
    cell: 'whitespace-nowrap'
  },
  {
    key: 'name',
    label: translate('auto.web.accounts.PlatformsTab.d15d954b22', 'Name'),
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
    label: translate('auto.web.accounts.PlatformsTab.434c663837', 'Description'),
    sort: (r) => r.description,
    render: (r) =>
      r.descriptionHidden ? (
        <span className="text-body italic">
          {translate(
            'auto.web.accounts.PlatformsTab.174a4bccd2',
            'Not shown: it looked like a password or a key.'
          )}
        </span>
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
    label: translate('auto.web.accounts.PlatformsTab.d795faebdf', 'Email'),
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
              <span className="sr-only">
                {' '}
                {translate(
                  'auto.web.accounts.PlatformsTab.e8dddaa9f1',
                  '(shows it on the Email tab)'
                )}
              </span>
            </Link>
          ) : (
            <span className="[overflow-wrap:anywhere]">{r.signInEmail}</span>
          )}
          {!r.inEmails && (
            <Badge>{translate('auto.web.accounts.PlatformsTab.3160f7812e', 'Not in Emails')}</Badge>
          )}
          {r.emailDisabled && (
            <Badge>
              {translate('auto.web.accounts.PlatformsTab.3233ce66d6', 'Disabled in Emails')}
            </Badge>
          )}
          {r.disabled && (
            <Badge>{translate('auto.web.accounts.PlatformsTab.2c83d40d4d', 'Disabled')}</Badge>
          )}
        </span>
      ) : (
        dash
      ),
    cell: 'min-w-[14rem]'
  },
  {
    key: 'password',
    label: translate('auto.web.accounts.PlatformsTab.e3ca1face1', 'Password'),
    sort: (r) => PASSWORD_ORDER.indexOf(r.passwordState),
    render: (r) =>
      r.passwordState === 'none' ? (
        dash
      ) : (
        <span className="inline-flex items-start gap-1.5" data-password-state={r.passwordState}>
          <KeyRoundIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {PASSWORD_STATE_WORDS[r.passwordState]}
          <span className="sr-only">
            {' '}
            {translate(
              'auto.web.accounts.PlatformsTab.9924ee79f4',
              '(the password is not shown in this list)'
            )}
          </span>
        </span>
      ),
    cell: 'min-w-[9rem]'
  },
  {
    key: 'phone',
    label: translate('auto.web.accounts.PlatformsTab.b8a8d6b326', 'Phone'),
    sort: (r) => r.phone,
    render: (r) =>
      r.phone ? (
        <span className="flex flex-col gap-0.5">
          <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <PhoneIcon aria-hidden className="size-3.5 shrink-0" />
              {r.phone}
            </span>
            {!r.contactLinked && (
              <Badge>
                {translate('auto.web.accounts.PlatformsTab.4245b82568', 'Not in Contacts')}
              </Badge>
            )}
            {r.contactDisabled && (
              <Badge>
                {translate('auto.web.accounts.PlatformsTab.4625158f65', 'Contact disabled')}
              </Badge>
            )}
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
    label: translate('auto.web.accounts.PlatformsTab.77cef3f936', 'Codebases'),
    sort: (r) => r.codebases.length,
    render: (r) =>
      r.codebases.length === 0 ? (
        dash
      ) : (
        <ul
          aria-label={translate('auto.web.accounts.PlatformsTab.77cef3f936', 'Codebases')}
          className="flex flex-wrap gap-1"
        >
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
  const t = useTranslate()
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
      <div
        role="status"
        aria-label={t('auto.web.accounts.PlatformsTab.caecfa8292', 'Loading the accounts')}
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
            ? t('auto.web.accounts.PlatformsTab.a6de416d90', 'Only for the owner')
            : data.why === 'down'
              ? t('auto.web.accounts.PlatformsTab.9664c4d320', "Can't reach the main PC")
              : t('auto.web.accounts.PlatformsTab.a22dce6bd4', "Couldn't load the accounts")
        }
        detail={data.message}
      >
        {data.why !== 'owner' && (
          <Button variant="secondary" onClick={reload}>
            {t('auto.web.accounts.PlatformsTab.ecb1878d68', 'Try again')}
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
            {t('auto.web.accounts.PlatformsTab.d7db13f156', 'Check again')}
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
      toast.success(t('auto.web.accounts.PlatformsTab.23c152f82f', 'Account enabled.'))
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
            ? t('auto.web.accounts.PlatformsTab.dbe0b7782c', 'No accounts yet.')
            : t(
                'auto.web.accounts.PlatformsTab.164f97202d',
                '{{value0}} account{{value1}}{{value2}}{{value3}}',
                {
                  value0: filtered.length,
                  value1: filtered.length === 1 ? '' : 's',
                  value2: on ? ` of ${all.length}` : '',
                  value3: showDisabled && off.length > 0 ? `, ${off.length} disabled` : ''
                }
              )}
        </p>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('auto.web.accounts.PlatformsTab.0a148dcd3d', 'Check the list again')}
          title={t('auto.web.accounts.PlatformsTab.d7db13f156', 'Check again')}
          onClick={reload}
        >
          <RefreshCwIcon />
        </Button>
      </div>

      {/* The CRM Accounts page's filters, as they are there. */}
      <div className="mt-3 flex justify-end">
        <Button {...humanOnly} onClick={onHuman(() => setAdding(true))}>
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.PlatformsTab.4b62fa5e65', 'Add account')}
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
            aria-label={t('auto.web.accounts.PlatformsTab.156301f12e', 'Search the accounts')}
            placeholder={t(
              'auto.web.accounts.PlatformsTab.859540d303',
              'Name, type, platform, email, phone, codebase…'
            )}
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            className="pl-9"
          />
        </div>
        <Select
          label={t('auto.web.accounts.PlatformsTab.ffa699a5cf', 'Type')}
          value={filters.type}
          onChange={(type) => set({ type })}
        >
          <option value="all">{t('auto.web.accounts.PlatformsTab.b247b77d07', 'All Types')}</option>
          <option value="none">{t('auto.web.accounts.PlatformsTab.2ed2f6ad3e', 'No type')}</option>
          {choices.types.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </Select>
        <Select
          label={t('auto.web.accounts.PlatformsTab.81e12ebf20', 'Platform')}
          value={filters.platform}
          onChange={(platform) => set({ platform })}
        >
          <option value="all">
            {t('auto.web.accounts.PlatformsTab.b24aec82b4', 'All Platforms')}
          </option>
          {choices.platforms.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </Select>
        <Select
          label={t('auto.web.accounts.PlatformsTab.e4f81cde7b', 'Codebase')}
          value={filters.codebase}
          onChange={(codebase) => set({ codebase })}
        >
          <option value="all">
            {t('auto.web.accounts.PlatformsTab.b1887651ec', 'All Codebases')}
          </option>
          <option value="none">
            {t('auto.web.accounts.PlatformsTab.e5e7985d7c', 'No codebase')}
          </option>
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
            {t('auto.web.accounts.PlatformsTab.0f3290c4db', 'Clear filters')}
          </Button>
        )}
      </div>

      <div
        data-quick-filters
        role="group"
        aria-label={t('auto.web.accounts.PlatformsTab.1029b6db19', 'Quick filters')}
        className="mt-3 flex flex-wrap items-center gap-2"
      >
        <span className="text-body-sm text-body">
          {t('auto.web.accounts.PlatformsTab.1029b6db19', 'Quick filters')}
        </span>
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
          title={t(
            'auto.web.accounts.PlatformsTab.7cfb36f761',
            'Accounts with no authenticator recorded'
          )}
          onClick={() => set({ noAuthenticator: !filters.noAuthenticator })}
        >
          {t('auto.web.accounts.PlatformsTab.0be0ee010f', 'No authenticator')}
        </Button>
        {filters.gap !== '' && (
          <Button type="button" size="sm" variant="ghost" onClick={() => set({ gap: '' })}>
            {t('auto.web.accounts.PlatformsTab.2cd60f63a3', 'Show all again')}
          </Button>
        )}
      </div>

      {all.length === 0 ? (
        <Notice
          icon={IdCardIcon}
          title={t('auto.web.accounts.PlatformsTab.9138b5de60', 'No accounts yet')}
          detail="The new database is connected and its tables are empty. Use the copy below to bring the CRM's accounts in."
          className="py-8"
        />
      ) : filtered.length === 0 ? (
        <p className="mt-4 text-body-sm text-body" role="status">
          {t('auto.web.accounts.PlatformsTab.339c1cd815', 'Nothing matches these filters.')}
        </p>
      ) : (
        <>
          <div
            data-pager
            className="mt-3 flex flex-wrap items-center justify-between gap-2 text-body-sm text-body"
          >
            <label className="flex items-center gap-2">
              {t('auto.web.accounts.PlatformsTab.3bc95570d5', 'Rows per page')}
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
              {plan.from}–{plan.to} {t('auto.web.accounts.PlatformsTab.4b4293248a', 'of')}
              {filtered.length}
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
                  {t('auto.web.accounts.PlatformsTab.c3a7a0ce68', 'First')}
                </Button>
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page <= 1}
                  onClick={() => setPage(plan.page - 1)}
                >
                  {t('auto.web.accounts.PlatformsTab.faebeaf72d', 'Prev')}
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
                  {t('auto.web.accounts.PlatformsTab.b84634c299', 'Next')}
                </Button>
                <Button
                  size="sm"
                  className="pointer-coarse:h-11"
                  variant="secondary"
                  disabled={plan.page >= plan.pages}
                  onClick={() => setPage(plan.pages)}
                >
                  {t('auto.web.accounts.PlatformsTab.acc29b8126', 'Last')}
                </Button>
              </div>
            )}
          </div>
          <div className="mt-2">
            <DataTable
              label={t('auto.web.accounts.PlatformsTab.e4e843b5b8', 'Accounts')}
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
                    {r.accountTypeDisabled
                      ? t('auto.web.accounts.PlatformsTab.fc40bbd180', '(disabled)')
                      : ''}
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
                  <span>
                    {r.disabled
                      ? t('auto.web.accounts.PlatformsTab.2c83d40d4d', 'Disabled')
                      : t('auto.web.accounts.PlatformsTab.610ae2bb1f', 'Active')}
                  </span>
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
        label={t('auto.web.accounts.PlatformsTab.f5ac326e78', 'Disabled accounts')}
        items={off.map((r) => ({
          id: r.id,
          name: r.name ?? r.signInEmail ?? r.platformName,
          kind: r.platformName,
          at: r.disabledAt ?? null
        }))}
        action={(i) => (
          <EnableButton
            label={t('auto.web.accounts.PlatformsTab.3de0db3e25', 'Enable {{value0}}', {
              value0: i.name
            })}
            onConfirm={() => void enable(i.id)}
          />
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
