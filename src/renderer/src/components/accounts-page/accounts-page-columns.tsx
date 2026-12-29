import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type {
  AccountsCodebaseRow,
  AccountsListTab,
  AccountsRowsByTab
} from '../../../../shared/accounts-page/accounts-page-types'
import type { AccountsColumn } from './AccountsTable'

const day = (iso: string | null): string => iso?.slice(0, 10) ?? ''

const parts = (names: string[]): string =>
  names.length > 0 ? ` (${names.join(', ').toUpperCase()})` : ''

function Note({ note, hidden }: { note: string | null; hidden: boolean }): React.ReactNode {
  const t = useTranslate()
  if (hidden) {
    return (
      <span className="text-muted-foreground italic">
        {t('accountsPage.noteHidden', 'Not shown: it may hold a secret')}
      </span>
    )
  }
  return note ?? <span className="text-muted-foreground">—</span>
}

function Link({ url, hidden }: { url: string | null; hidden: boolean }): React.ReactNode {
  const t = useTranslate()
  if (hidden) {
    return (
      <span className="text-muted-foreground italic">
        {t('accountsPage.linkHidden', 'Link hidden')}
      </span>
    )
  }
  if (!url) {
    return <span className="text-muted-foreground">—</span>
  }
  return /^https?:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {url}
    </a>
  ) : (
    url
  )
}

/** A codebase's name, opening to its repositories, deployments and the accounts behind them. */
function CodebaseName({ row }: { row: AccountsCodebaseRow }): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight
  const more = row.details.length > 0 || row.platforms.length > 0 || !!row.note || row.noteHidden
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={!more}
        aria-expanded={more ? open : undefined}
        onClick={() => setOpen(!open)}
        className="flex cursor-pointer items-start gap-1 text-left font-medium disabled:cursor-default"
      >
        <Chevron aria-hidden className={`mt-0.5 size-3.5 shrink-0 ${more ? '' : 'invisible'}`} />
        {row.name}
      </button>
      {open ? (
        <div className="space-y-2 pl-4.5 text-xs">
          {row.note || row.noteHidden ? (
            <p>
              <Note note={row.note} hidden={row.noteHidden} />
            </p>
          ) : null}
          {row.details.map((detail) => (
            <p key={`${detail.name}-${detail.url}`}>
              <span className="text-muted-foreground">{detail.name}: </span>
              <Link url={detail.url} hidden={detail.urlHidden} />
              {detail.disabled ? ` (${t('accountsPage.disabled', 'Disabled')})` : ''}
            </p>
          ))}
          {row.platforms.map((link, index) => (
            <p key={index}>
              <span className="text-muted-foreground">{link.platform}: </span>
              {[link.name, link.signInEmail].filter(Boolean).join(' · ')}
              {parts(link.parts)}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function accountsColumns<Tab extends AccountsListTab>(
  tab: Tab,
  t: Translate
): AccountsColumn<AccountsRowsByTab[Tab]>[] {
  const yesNo = (value: boolean): string =>
    value ? t('accountsPage.yes', 'Yes') : t('accountsPage.no', 'No')
  const status = (disabled: boolean): string =>
    disabled ? t('accountsPage.disabled', 'Disabled') : t('accountsPage.active', 'Active')

  const columns: { [K in AccountsListTab]: AccountsColumn<AccountsRowsByTab[K]>[] } = {
    email: [
      { label: t('accountsPage.address', 'Address'), value: (row) => row.address },
      { label: t('accountsPage.status', 'Status'), value: (row) => status(row.disabled) },
      {
        label: t('accountsPage.recoveryEmail', 'Recovery email'),
        value: (row) => row.recoveryEmail ?? ''
      },
      { label: t('accountsPage.phone', 'Phone'), value: (row) => row.phone ?? '' },
      { label: t('accountsPage.usedFor', 'Used for'), value: (row) => row.usedFor.join(', ') },
      {
        label: t('accountsPage.note', 'Note'),
        value: (row) => row.note ?? '',
        render: (row) => <Note note={row.note} hidden={row.noteHidden} />
      },
      {
        label: t('accountsPage.passwordStored', 'Password stored'),
        value: (row) => yesNo(row.hasPassword)
      },
      {
        label: t('accountsPage.authenticator', 'Authenticator'),
        value: (row) => row.authenticator ?? ''
      },
      { label: t('accountsPage.updated', 'Updated'), value: (row) => day(row.updatedAt) }
    ],
    platforms: [
      {
        label: t('accountsPage.name', 'Name'),
        value: (row) => row.name ?? row.signInEmail ?? ''
      },
      { label: t('accountsPage.platform', 'Platform'), value: (row) => row.platform },
      { label: t('accountsPage.type', 'Type'), value: (row) => row.accountType ?? '' },
      { label: t('accountsPage.status', 'Status'), value: (row) => status(row.disabled) },
      { label: t('accountsPage.email', 'Email'), value: (row) => row.signInEmail ?? '' },
      {
        label: t('accountsPage.phone', 'Phone'),
        value: (row) => [row.phone, row.contactName].filter(Boolean).join(' · ')
      },
      {
        label: t('accountsPage.codebases', 'Codebases'),
        value: (row) =>
          row.codebases.map((codebase) => `${codebase.name}${parts(codebase.parts)}`).join(', ')
      },
      {
        label: t('accountsPage.description', 'Description'),
        value: (row) => row.note ?? '',
        render: (row) => <Note note={row.note} hidden={row.noteHidden} />
      },
      {
        label: t('accountsPage.passwordStored', 'Password stored'),
        value: (row) => yesNo(row.passwordStored)
      },
      { label: t('accountsPage.updated', 'Updated'), value: (row) => day(row.updatedAt) }
    ],
    codebases: [
      {
        label: t('accountsPage.name', 'Name'),
        value: (row) => row.name,
        render: (row) => <CodebaseName row={row} />
      },
      {
        label: t('accountsPage.status', 'Status'),
        value: (row) =>
          row.disabled ? t('accountsPage.retired', 'Retired') : t('accountsPage.live', 'Live')
      },
      { label: t('accountsPage.stack', 'Stack'), value: (row) => row.stack ?? '' },
      {
        label: t('accountsPage.repository', 'Repository'),
        value: (row) => row.repoUrl ?? '',
        render: (row) => <Link url={row.repoUrl} hidden={row.repoHidden} />
      },
      { label: t('accountsPage.localPath', 'Local path'), value: (row) => row.localPath ?? '' },
      { label: t('accountsPage.owner', 'Owner'), value: (row) => row.owner ?? '' },
      {
        label: t('accountsPage.product', 'Product / service'),
        value: (row) => row.services.join(', ')
      },
      {
        label: t('accountsPage.variables', 'Variables'),
        value: (row) => (row.envCount ? String(row.envCount) : '')
      },
      { label: t('accountsPage.updated', 'Updated'), value: (row) => day(row.updatedAt) }
    ]
  }
  return columns[tab]
}
