import { useState } from 'react'
import { toast } from './ui/sonner'
import {
  authenticatorWords,
  hasAuthenticator
} from '../../../../shared/accounts-tabs/authenticator'
import { useSearchParams } from './nav'
import {
  DatabaseIcon,
  KeyRoundIcon,
  LockKeyholeIcon,
  MailIcon,
  RefreshCwIcon,
  SearchIcon,
  UnplugIcon,
  XIcon
} from 'lucide-react'
import { Notice } from './ui/notice'
import { StatusDot } from './ui/status-dot'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Skeleton } from './ui/skeleton'
import {
  filterEmailRows,
  statusWords,
  type EmailAccountRow,
  type ImportReport,
  type NotConnected
} from '../../../../shared/accounts-tabs/email-accounts'
import { dateWords, type SortState } from '../../../../shared/accounts-tabs/accounts-table'
import { DataTable, type Column } from './DataTable'
import { DisabledRows } from './DisabledRows'
import { EnableButton } from './DisableControls'
import { EmailModal } from './EmailModal'
import { RowReveal } from './EmailReveal'
import { PlusIcon } from 'lucide-react'
import { enableEmail, useEmailAccounts } from './email-data'
import { useShowDisabled } from './disabled-view'
import { humanOnly, onHuman } from './human-guard'
import { ImportPanel } from './ImportPanel'
import { ShowDisabledSwitch } from './ShowDisabledSwitch'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

const TITLES: Record<NotConnected, string> = {
  'needs-update': 'The database needs an update',
  'not-set-up': 'Not connected to the new database yet',
  'package-missing': 'The database connector is not installed yet',
  login: 'The new database refused the login',
  unreachable: "Can't reach the new database",
  'no-tables': 'The tables are not in the new database yet'
}

function AddNote() {
  const t = useTranslate()
  return (
    <section
      aria-label={t('auto.web.accounts.EmailTab.be37b8bbc7', 'Adding an account')}
      className="mt-6 flex flex-col gap-2 rounded-lg border border-hairline bg-surface-card p-4"
    >
      <div className="flex items-center gap-2">
        <LockKeyholeIcon aria-hidden className="size-4 shrink-0 text-body" />
        <h3 className="text-title-sm text-ink">
          {t('auto.web.accounts.EmailTab.be37b8bbc7', 'Adding an account')}
        </h3>
      </div>
      <p className="max-w-[64ch] text-body-sm text-body">
        {t(
          'auto.web.accounts.EmailTab.bcda2a3766',
          'Accounts get here by the copy from the CRM. Add an account with the Add email button; open an account to edit, disable or reveal its password. A password is shown only when you ask for it (Reveal), for a few seconds, and nothing on this page signs in to a mailbox.'
        )}
      </p>
    </section>
  )
}

const dash = <span className="text-body">—</span>

const COLUMNS: Column<EmailAccountRow>[] = [
  {
    key: 'address',
    label: translate('auto.web.accounts.EmailTab.bd332a8ef7', 'Address'),
    sort: (a) => a.address,
    render: (a) => a.address,
    card: 'hide',
    cell: 'min-w-[16rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'provider',
    label: translate('auto.web.accounts.EmailTab.73af6cd972', 'Provider'),
    sort: (a) => a.provider,
    render: (a) => a.provider,
    card: 'hide'
  },
  {
    key: 'status',
    label: translate('auto.web.accounts.EmailTab.6d32bec5fb', 'Status'),
    sort: (a) => a.disabled,
    render: (a) => (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <StatusDot status={a.disabled ? 'idle' : 'done'} />
        {statusWords(a) === 'Switched off' ? 'Disabled' : statusWords(a)}
      </span>
    ),
    card: 'hide'
  },
  {
    key: 'recovery',
    label: translate('auto.web.accounts.EmailTab.46e1e0ab91', 'Recovery email'),
    sort: (a) => a.recoveryEmail,
    render: (a) => a.recoveryEmail ?? dash,
    cell: 'min-w-[11rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'phone',
    label: translate('auto.web.accounts.EmailTab.43976de9aa', 'Phone'),
    sort: (a) => a.phone,
    render: (a) => a.phone ?? dash,
    cell: 'whitespace-nowrap'
  },
  {
    key: 'used',
    label: translate('auto.web.accounts.EmailTab.a0fbdc8a0f', 'Used for'),
    sort: (a) => a.usedFor.join(', '),
    render: (a) =>
      a.usedFor.length === 0 ? (
        dash
      ) : (
        <ul
          aria-label={translate('auto.web.accounts.EmailTab.a0fbdc8a0f', 'Used for')}
          className="flex flex-wrap gap-1"
        >
          {a.usedFor.map((u, i) => (
            <li
              key={`${u}-${i}`}
              className="rounded-pill bg-surface-strong px-2 py-0.5 text-caption text-body-strong"
            >
              {u}
            </li>
          ))}
        </ul>
      ),
    cell: 'min-w-[10rem]'
  },
  {
    key: 'note',
    label: translate('auto.web.accounts.EmailTab.a2d34adb9a', 'Note'),
    sort: (a) => a.note,
    render: (a) =>
      a.noteHidden ? (
        <span className="text-body italic">
          {translate(
            'auto.web.accounts.EmailTab.517b2e3126',
            'Not shown: it mentions a password or a key.'
          )}
        </span>
      ) : (
        (a.note ?? dash)
      ),
    cell: 'min-w-[12rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'password',
    label: translate('auto.web.accounts.EmailTab.2e1deb6d58', 'Password stored'),
    sort: (a) => a.hasPassword,
    render: (a) =>
      a.hasPassword ? (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <KeyRoundIcon aria-hidden className="size-3.5 shrink-0" />
          {translate('auto.web.accounts.EmailTab.67428ca35d', 'Yes')}
          <RowReveal id={a.id} address={a.address} />
        </span>
      ) : (
        <span className="text-body">
          {translate('auto.web.accounts.EmailTab.b974737246', 'No')}
        </span>
      ),
    cell: 'whitespace-nowrap'
  },
  {
    key: 'authenticator',
    label: translate('auto.web.accounts.EmailTab.b2705f907c', 'Authenticator'),
    sort: (a) => a.authenticatorEmail ?? '',
    render: (a) => authenticatorWords(a),
    cell: 'min-w-[14rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'updated',
    label: translate('auto.web.accounts.EmailTab.6576b48d68', 'Updated'),
    sort: (a) => a.updatedAt,
    render: (a) => dateWords(a.updatedAt),
    cell: 'whitespace-nowrap'
  }
]

export function EmailTab() {
  const t = useTranslate()
  const showDisabled = useShowDisabled('email')
  const { data, reload, refresh } = useEmailAccounts(showDisabled)
  // The copy's report is kept here, so it stays on screen while the list is asked again.
  const [report, setReport] = useState<ImportReport | null>(null)
  const [word, setWord] = useState('')
  const [noAuth, setNoAuth] = useState(false)
  // Sorted by address to start with; a click on a header (or the "Sort by" select on a phone) changes it.
  const [sort, setSort] = useState<SortState>({ key: 'address', dir: 'asc' })
  // A link from another tab (a codebase's email account) names a row: it is scrolled to and marked.
  const [params] = useSearchParams()
  const highlight = params.get('row')
  const [editing, setEditing] = useState<
    { mode: 'add' } | { mode: 'edit'; row: EmailAccountRow } | null
  >(null)

  if (data.loading) {
    return (
      <div
        role="status"
        aria-label={t('auto.web.accounts.EmailTab.83568ca34e', 'Loading the email accounts')}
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
            ? t('auto.web.accounts.EmailTab.8b333a07b2', 'Only for the owner')
            : data.why === 'down'
              ? t('auto.web.accounts.EmailTab.e01ce26608', "Can't reach the main PC")
              : t('auto.web.accounts.EmailTab.c76507cee7', "Couldn't load the email accounts")
        }
        detail={data.message}
      >
        {data.why !== 'owner' && (
          <Button variant="secondary" onClick={reload}>
            {t('auto.web.accounts.EmailTab.e94e706aa3', 'Try again')}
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
            {t('auto.web.accounts.EmailTab.1423a673f3', 'Check again')}
          </Button>
        </Notice>
        <ImportPanel report={report} onReport={setReport} onCopied={refresh} />
        <AddNote />
      </>
    )
  }

  // The table holds the LIVE accounts; the disabled ones (only with "Show disabled") are listed apart under it.
  const all = data.accounts.filter((a) => !a.disabled)
  const off = data.accounts.filter((a) => a.disabled)
  const shown = filterEmailRows(all, { search: word, status: 'all' }).filter(
    (a) => !noAuth || !hasAuthenticator(a)
  )
  const filtering = word.trim() !== '' || noAuth
  // Enable brings a disabled account back exactly as it was; the list is asked again without the loading state.
  const enable = async (id: string) => {
    try {
      await enableEmail(id)
      toast.success(t('auto.web.accounts.EmailTab.3a2400668a', 'Email account enabled.'))
      refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div data-email-tab>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-body-sm text-body-strong" role="status">
          {all.length === 0
            ? t('auto.web.accounts.EmailTab.30f1e089ca', 'No email accounts yet.')
            : t(
                'auto.web.accounts.EmailTab.d8e849131c',
                '{{value0}} email account{{value1}}{{value2}}',
                {
                  value0: all.length,
                  value1: all.length === 1 ? '' : 's',
                  value2: showDisabled && off.length > 0 ? `, ${off.length} disabled` : ''
                }
              )}
        </p>
        <ShowDisabledSwitch surface="email" />
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('auto.web.accounts.EmailTab.cb4fb3e79a', 'Check the list again')}
          title={t('auto.web.accounts.EmailTab.1423a673f3', 'Check again')}
          onClick={reload}
        >
          <RefreshCwIcon />
        </Button>
      </div>

      {/* The search word (the CRM Emails page's state filter is "Show disabled" now: a disabled account is not in the table); "Clear filters" when one is set. */}
      <div
        data-email-filters
        className="mt-3 flex flex-col gap-3 min-[480px]:flex-row min-[480px]:flex-wrap min-[480px]:items-center"
      >
        <div className="relative w-full min-w-0 min-[480px]:w-auto min-[480px]:min-w-[220px] min-[480px]:flex-1">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-body"
          />
          <Input
            type="search"
            aria-label={t('auto.web.accounts.EmailTab.e0fb8b26f1', 'Search the email accounts')}
            placeholder={t('auto.web.accounts.EmailTab.f7e59fb559', 'Search email, phone, note')}
            value={word}
            onChange={(e) => setWord(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button
          {...humanOnly}
          className="shrink-0"
          onClick={onHuman(() => setEditing({ mode: 'add' }))}
        >
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.EmailTab.53eccf6c69', 'Add email')}
        </Button>
        <Button
          variant={noAuth ? 'secondary' : 'ghost'}
          aria-pressed={noAuth}
          onClick={() => setNoAuth((v) => !v)}
        >
          {t('auto.web.accounts.EmailTab.f88066b477', 'No authenticator')}
        </Button>
        {filtering && (
          <Button
            variant="ghost"
            onClick={() => {
              setWord('')
              setNoAuth(false)
            }}
          >
            <XIcon aria-hidden />
            {t('auto.web.accounts.EmailTab.6ffe5ac534', 'Clear filters')}
          </Button>
        )}
      </div>
      {filtering && all.length > 0 && (
        <p className="mt-2 text-caption text-body" role="status">
          {t('web.accounts.email.filteredCount', 'Showing {{shown}} of {{total}}.', {
            shown: shown.length,
            total: all.length
          })}
        </p>
      )}

      {all.length === 0 ? (
        <Notice
          icon={MailIcon}
          title={t('auto.web.accounts.EmailTab.e2e74997b3', 'No email accounts yet')}
          detail="The new database is connected and its tables are empty. Accounts appear here once they are added."
          className="py-8"
        />
      ) : shown.length === 0 ? (
        <p className="mt-4 text-body-sm text-body" role="status">
          {t('auto.web.accounts.EmailTab.e016cdbd72', 'Nothing matches these filters.')}
        </p>
      ) : (
        <div className="mt-3">
          <DataTable
            label={t('auto.web.accounts.EmailTab.7112af90bf', 'Email accounts')}
            rows={shown}
            columns={COLUMNS}
            rowKey={(a) => a.id}
            sort={sort}
            onSort={setSort}
            title={(a) => a.address}
            badge={(a) => (
              <>
                <span>{a.provider}</span>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1.5">
                  <StatusDot status={a.disabled ? 'idle' : 'done'} />
                  {a.disabled
                    ? t('auto.web.accounts.EmailTab.82de8c0383', 'Disabled')
                    : t('auto.web.accounts.EmailTab.b4ba31acae', 'Active')}
                </span>
                {a.hasPassword && <RowReveal id={a.id} address={a.address} />}
              </>
            )}
            copyText={(a) => a.address}
            copyLabel={(a) => `Copy the address ${a.address}`}
            dim={(a) => a.disabled}
            highlightId={highlight}
            onOpen={(r) => setEditing({ mode: 'edit', row: r })}
            onEdit={(r) => setEditing({ mode: 'edit', row: r })}
            editLabel={(a) => `Edit ${a.address}`}
          />
        </div>
      )}

      <DisabledRows
        on={showDisabled}
        label={t('auto.web.accounts.EmailTab.5925333483', 'Disabled email accounts')}
        items={off.map((a) => ({
          id: a.id,
          name: a.address,
          kind: a.provider,
          at: a.disabledAt ?? null
        }))}
        action={(i) => (
          <EnableButton
            label={t('auto.web.accounts.EmailTab.746c702bfd', 'Enable {{value0}}', {
              value0: i.name
            })}
            onConfirm={() => void enable(i.id)}
          />
        )}
      />

      {editing && (
        <EmailModal
          mode={editing.mode}
          account={editing.mode === 'edit' ? editing.row : null}
          onClose={() => setEditing(null)}
          onChanged={reload}
        />
      )}
      <ImportPanel report={report} onReport={setReport} onCopied={refresh} />
      <AddNote />
    </div>
  )
}
