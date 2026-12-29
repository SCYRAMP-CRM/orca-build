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

const TITLES: Record<NotConnected, string> = {
  'needs-update': 'The database needs an update',
  'not-set-up': 'Not connected to the new database yet',
  'package-missing': 'The database connector is not installed yet',
  login: 'The new database refused the login',
  unreachable: "Can't reach the new database",
  'no-tables': 'The tables are not in the new database yet'
}

function AddNote() {
  return (
    <section
      aria-label="Adding an account"
      className="mt-6 flex flex-col gap-2 rounded-lg border border-hairline bg-surface-card p-4"
    >
      <div className="flex items-center gap-2">
        <LockKeyholeIcon aria-hidden className="size-4 shrink-0 text-body" />
        <h3 className="text-title-sm text-ink">Adding an account</h3>
      </div>
      <p className="max-w-[64ch] text-body-sm text-body">
        Accounts get here by the copy from the CRM. Add an account with the Add email button; open
        an account to edit, disable or reveal its password. A password is shown only when you ask
        for it (Reveal), for a few seconds, and nothing on this page signs in to a mailbox.
      </p>
    </section>
  )
}

const dash = <span className="text-body">—</span>

const COLUMNS: Column<EmailAccountRow>[] = [
  {
    key: 'address',
    label: 'Address',
    sort: (a) => a.address,
    render: (a) => a.address,
    card: 'hide',
    cell: 'min-w-[16rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'provider',
    label: 'Provider',
    sort: (a) => a.provider,
    render: (a) => a.provider,
    card: 'hide'
  },
  {
    key: 'status',
    label: 'Status',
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
    label: 'Recovery email',
    sort: (a) => a.recoveryEmail,
    render: (a) => a.recoveryEmail ?? dash,
    cell: 'min-w-[11rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'phone',
    label: 'Phone',
    sort: (a) => a.phone,
    render: (a) => a.phone ?? dash,
    cell: 'whitespace-nowrap'
  },
  {
    key: 'used',
    label: 'Used for',
    sort: (a) => a.usedFor.join(', '),
    render: (a) =>
      a.usedFor.length === 0 ? (
        dash
      ) : (
        <ul aria-label="Used for" className="flex flex-wrap gap-1">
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
    label: 'Note',
    sort: (a) => a.note,
    render: (a) =>
      a.noteHidden ? (
        <span className="text-body italic">Not shown: it mentions a password or a key.</span>
      ) : (
        (a.note ?? dash)
      ),
    cell: 'min-w-[12rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'password',
    label: 'Password stored',
    sort: (a) => a.hasPassword,
    render: (a) =>
      a.hasPassword ? (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <KeyRoundIcon aria-hidden className="size-3.5 shrink-0" />
          Yes
          <RowReveal id={a.id} address={a.address} />
        </span>
      ) : (
        <span className="text-body">No</span>
      ),
    cell: 'whitespace-nowrap'
  },
  {
    key: 'authenticator',
    label: 'Authenticator',
    sort: (a) => a.authenticatorEmail ?? '',
    render: (a) => authenticatorWords(a),
    cell: 'min-w-[14rem] [overflow-wrap:anywhere]'
  },
  {
    key: 'updated',
    label: 'Updated',
    sort: (a) => a.updatedAt,
    render: (a) => dateWords(a.updatedAt),
    cell: 'whitespace-nowrap'
  }
]

export function EmailTab() {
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
      <div role="status" aria-label="Loading the email accounts" className="flex flex-col gap-2">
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
              : "Couldn't load the email accounts"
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
      toast.success('Email account enabled.')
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
            ? 'No email accounts yet.'
            : `${all.length} email account${all.length === 1 ? '' : 's'}${showDisabled && off.length > 0 ? `, ${off.length} disabled` : ''}`}
        </p>
        <ShowDisabledSwitch surface="email" />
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
            aria-label="Search the email accounts"
            placeholder="Search email, phone, note"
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
          Add email
        </Button>
        <Button
          variant={noAuth ? 'secondary' : 'ghost'}
          aria-pressed={noAuth}
          onClick={() => setNoAuth((v) => !v)}
        >
          No authenticator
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
            Clear filters
          </Button>
        )}
      </div>
      {filtering && all.length > 0 && (
        <p className="mt-2 text-caption text-body" role="status">
          Showing {shown.length} of {all.length}.
        </p>
      )}

      {all.length === 0 ? (
        <Notice
          icon={MailIcon}
          title="No email accounts yet"
          detail="The new database is connected and its tables are empty. Accounts appear here once they are added."
          className="py-8"
        />
      ) : shown.length === 0 ? (
        <p className="mt-4 text-body-sm text-body" role="status">
          Nothing matches these filters.
        </p>
      ) : (
        <div className="mt-3">
          <DataTable
            label="Email accounts"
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
                  {a.disabled ? 'Disabled' : 'Active'}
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
        label="Disabled email accounts"
        items={off.map((a) => ({
          id: a.id,
          name: a.address,
          kind: a.provider,
          at: a.disabledAt ?? null
        }))}
        action={(i) => (
          <EnableButton label={`Enable ${i.name}`} onConfirm={() => void enable(i.id)} />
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
