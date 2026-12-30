import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from './nav'
import {
  ClipboardPasteIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon
} from 'lucide-react'
import { toast } from './ui/sonner'
import { Tabs } from './ui/tabs'
import { Button } from './ui/button'
import { cn } from './class-names'
import {
  ENV_SUGGESTIONS,
  envRank,
  mayShowName,
  SECTION_WORDS,
  TAB_LIMITS,
  type TabSection,
  type TabsAnswer,
  type TabsLink,
  type TabsSubset,
  type TabsVar
} from '../../../../shared/accounts-tabs/codebase-tabs'
import { parseEnvText } from '../../../../shared/accounts-tabs/env-paste'
import type { PlatformAccountRow } from '../../../../shared/accounts-tabs/platform-accounts'
import * as api from './codebase-tabs-data'
import { useShowEnvValues } from './codebase-env-show'
import {
  pickEnvironment,
  readChosenEnv,
  rememberChosenEnv,
  useShowAllEnvSets
} from './codebase-env-view'
import { useFiveCodebaseTabs } from './codebase-tabs-mode'
import { useShowDisabled } from './disabled-view'
import { disabledWords } from './disabled-words'
import { DisableOnce, EnableButton } from './DisableControls'
import { humanOnly, onHuman, onHumanSubmit, refuseUntrusted } from './human-guard'
import { AccountPick } from './LinkAccount'
import { LinkAccountsContext } from './link-account-context'
import { PlatformAddModal } from './PlatformAddModal'
import { loadPlatforms } from './platforms-data'
import { ShowDisabledSwitch } from './ShowDisabledSwitch'
import { useTranslate } from '@/i18n/use-translate'

// Keyboard: every control is a button or a labelled field, in reading order; Tab moves through them and Enter sends a form.

/** A revealed secret value is shown for this many seconds, then hidden again (the same rule as the email passwords). */
const REVEAL_SECONDS = 8
const REVEAL_ALL_SECONDS = 30
const touchBtn = 'pointer-coarse:h-11'

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const areaClass =
  'min-h-20 w-full min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 py-2 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring'
const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Runs one change, then asks the agent again so the page shows what is kept; a failure is said plainly. */
function useChange(reload: () => void) {
  return async (act: () => Promise<unknown>, done?: string): Promise<boolean> => {
    try {
      await act()
      if (done) toast.success(done)
      reload()
      return true
    } catch (e) {
      toast.error(message(e))
      return false
    }
  }
}

export function CodebaseTabs({
  codebaseId,
  initialTab
}: {
  codebaseId: string
  initialTab?: string | null
}) {
  const t = useTranslate()
  const [data, setData] = useState<TabsAnswer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const showDisabled = useShowDisabled('codebase')
  useEffect(() => {
    let current = true
    api
      .loadTabs(codebaseId, showDisabled)
      .then((a) => {
        if (!current) return
        setError(null)
        setData(a)
      })
      .catch((e) => current && setError(message(e)))
    return () => {
      current = false
    }
  }, [codebaseId, tick, showDisabled])
  const change = useChange(() => setTick((n) => n + 1))
  const five = useFiveCodebaseTabs()
  const [accounts, setAccounts] = useState<PlatformAccountRow[] | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const pickers = useRef(new Map<string, (id: string) => void>())
  const refreshAccounts = () => {
    void loadPlatforms().then((a) => {
      if (a.ok && a.connected) setAccounts(a.accounts)
      else setAccounts([])
    })
  }
  useEffect(() => {
    let alive = true
    void loadPlatforms().then((a) => {
      if (alive) setAccounts(a.ok && a.connected ? a.accounts : [])
    })
    return () => {
      alive = false
    }
  }, [])
  const linkAccounts = {
    accounts,
    addAccount: (key: string) => setAdding(key),
    register: (key: string, fn: (id: string) => void) => {
      pickers.current.set(key, fn)
      return () => {
        if (pickers.current.get(key) === fn) pickers.current.delete(key)
      }
    }
  }
  const onAccountCreated = (id: string) => {
    if (adding) pickers.current.get(adding)?.(id)
    refreshAccounts()
  }

  if (error)
    return (
      <p role="alert" className="text-body-sm text-error">
        {error}
      </p>
    )
  if (!data)
    return (
      <p className="text-body-sm text-body">
        {t('auto.web.accounts.CodebaseTabs.bf6005fbf8', 'Loading…')}
      </p>
    )

  const section = (s: TabSection): ReactNode => (
    <SectionPanel
      key={`${s}:${data.sections[s]}`}
      codebaseId={codebaseId}
      section={s}
      description={data.sections[s]}
      links={data.links.filter((l) => l.section === s)}
      change={change}
    />
  )
  const named: Record<
    'fe' | 'be' | 'database' | 'deployment' | 'env',
    { label: string; content: ReactNode }
  > = {
    fe: { label: five ? SECTION_WORDS.fe : 'Frontend', content: section('fe') },
    be: { label: five ? SECTION_WORDS.be : 'Backend', content: section('be') },
    database: { label: five ? SECTION_WORDS.database : 'DB', content: section('database') },
    deployment: { label: SECTION_WORDS.deployment, content: section('deployment') },
    env: {
      label: t('auto.web.accounts.CodebaseTabs.2a7fefb69a', 'Env'),
      content: (
        <EnvPanel
          key="env"
          codebaseId={codebaseId}
          subsets={data.subsets}
          keyOk={data.keyOk}
          pc={data.pc}
          change={change}
        />
      )
    }
  }
  const order = five
    ? (['be', 'fe', 'deployment', 'database', 'env'] as const)
    : (['fe', 'be', 'database', 'env'] as const)
  const tabs: { value: string; label: string; content: ReactNode }[] = order.map((value) => ({
    value,
    label: named[value].label,
    content: named[value].content
  }))
  const off =
    data.links.filter((l) => l.disabled).length +
    data.subsets.filter((s) => s.disabled).length +
    data.subsets.reduce((n, s) => n + s.vars.filter((v) => v.disabled).length, 0)
  return (
    <LinkAccountsContext.Provider value={linkAccounts}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ShowDisabledSwitch surface="codebase" />
        {showDisabled && (
          <p role="status" data-disabled-count className="text-body-sm text-body">
            {off === 0
              ? t(
                  'auto.web.accounts.CodebaseTabs.dae7eaf46d',
                  'Nothing is disabled in this codebase.'
                )
              : t(
                  'auto.web.accounts.CodebaseTabs.8ef8701819',
                  '{{value0}} disabled in this codebase, listed with their Enable button.',
                  { value0: off }
                )}
          </p>
        )}
      </div>
      <Tabs tabs={tabs} initial={initialTab ?? undefined} />
      <PlatformAddModal
        open={adding !== null}
        onClose={() => setAdding(null)}
        onChanged={refreshAccounts}
        onCreated={onAccountCreated}
      />
    </LinkAccountsContext.Provider>
  )
}

type Change = (act: () => Promise<unknown>, done?: string) => Promise<boolean>

// --- BE, FE, Deployment, Database -------------------------------------------------------------------------------------------

function SectionPanel({
  codebaseId,
  section,
  description,
  links,
  change
}: {
  codebaseId: string
  section: TabSection
  description: string
  links: TabsLink[]
  change: Change
}) {
  const t = useTranslate()
  // The draft starts from the saved text; the panel is keyed by that text (see CodebaseTabs), so a saved change starts it again.
  const [draft, setDraft] = useState(description)
  const word = SECTION_WORDS[section]
  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void change(
            () => api.saveSection(codebaseId, section, draft.trim()),
            `${word} description saved.`
          )
        }}
      >
        <label htmlFor={`cb-desc-${section}`} className="text-body-sm font-medium text-ink">
          {word} {t('auto.web.accounts.CodebaseTabs.f5479b2dae', 'description')}
        </label>
        <textarea
          id={`cb-desc-${section}`}
          className={areaClass}
          value={draft}
          maxLength={TAB_LIMITS.description}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t(
            'auto.web.accounts.CodebaseTabs.ac0e2b314f',
            'What the {{value0}} side is',
            { value0: word }
          )}
        />
        <div>
          <Button type="submit" size="sm" disabled={draft.trim() === description.trim()}>
            {t('auto.web.accounts.CodebaseTabs.1a331c25d5', 'Save description')}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2">
        <h4 className="text-body-sm font-medium text-ink">
          {word} {t('auto.web.accounts.CodebaseTabs.87b27b18ba', 'links')}
        </h4>
        {links.every((l) => l.disabled) && (
          <p className="text-body-sm text-body">
            {t('auto.web.accounts.CodebaseTabs.fb1a1111f4', 'No links yet.')}
          </p>
        )}
        <ul className="flex flex-col gap-2">
          {/* the live links first, then (only with "Show disabled") the disabled ones */}
          {[...links.filter((l) => !l.disabled), ...links.filter((l) => l.disabled)].map((l) => (
            <LinkItem key={l.id} link={l} change={change} />
          ))}
        </ul>
        <AddLink codebaseId={codebaseId} section={section} change={change} />
      </div>
    </div>
  )
}

function LinkItem({ link, change }: { link: TabsLink; change: Change }) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [label, setLabel] = useState(link.label)
  const [url, setUrl] = useState(link.url)
  const [note, setNote] = useState(link.description)
  const [account, setAccount] = useState<string | null>(link.platformId)
  if (link.disabled)
    return (
      <li
        data-disabled-row
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-hairline-soft bg-surface-card p-3"
      >
        <span className="min-w-0 flex-1 text-body-sm font-medium text-ink [overflow-wrap:anywhere]">
          {link.label}
        </span>
        <span className="text-caption text-body">{disabledWords(link.disabledAt)}</span>
        <EnableButton
          label={t('auto.web.accounts.CodebaseTabs.227a905f3b', 'Enable {{value0}}', {
            value0: link.label
          })}
          onConfirm={() => void change(() => api.enableLink(link.id), 'Link enabled.')}
        />
      </li>
    )
  if (editing)
    return (
      <li className="flex flex-col gap-2 rounded-md border border-hairline-soft bg-surface-card p-3">
        <LinkFields
          label={label}
          url={url}
          note={note}
          setLabel={setLabel}
          setUrl={setUrl}
          setNote={setNote}
          idp={`edit-${link.id}`}
        />
        <div className="grid gap-2 sm:grid-cols-2">
          <AccountPick
            pickKey={`edit-${link.id}`}
            id={`edit-${link.id}`}
            url={url}
            value={account}
            onChange={setAccount}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={async () => {
              const ok = await change(
                () =>
                  api.updateLink(link.id, {
                    label,
                    url,
                    description: note,
                    ...(account !== link.platformId ? { accountId: account } : {})
                  }),
                'Link saved.'
              )
              if (ok) setEditing(false)
            }}
          >
            {t('auto.web.accounts.CodebaseTabs.f4b8f57c2d', 'Save link')}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setEditing(false)}>
            {t('auto.web.accounts.CodebaseTabs.0b97990d30', 'Cancel')}
          </Button>
        </div>
      </li>
    )
  return (
    <li className="flex flex-col gap-1 rounded-md border border-hairline-soft bg-surface-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        {/^https?:\/\//i.test(link.url) ? (
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="focus-inset inline-flex items-center gap-1 text-body-sm font-medium text-ink underline-offset-2 hover:underline"
          >
            {link.label}
            <ExternalLinkIcon aria-hidden className="size-3.5" />
            <span className="sr-only">
              {t('auto.web.accounts.CodebaseTabs.c8bea0f2ec', '(opens in a new tab)')}
            </span>
          </a>
        ) : (
          // An address that is not a web address is shown as text, never made a link.
          <span className="text-body-sm font-medium text-ink">{link.label}</span>
        )}
      </div>
      <p className="text-caption text-body [overflow-wrap:anywhere]">{link.url}</p>
      {link.platformId && (
        <p className="text-body-sm text-body-strong">
          {t('auto.web.accounts.CodebaseTabs.7539b58872', 'Account:')}{' '}
          <Link
            to={`/accounts?tab=accounts&open=${encodeURIComponent(link.platformId)}`}
            className="focus-inset font-medium text-ink underline underline-offset-2"
          >
            {link.accountName ?? t('auto.web.accounts.CodebaseTabs.f9f2c98263', 'Open the account')}
            {link.accountPlatform ? ` (${link.accountPlatform})` : ''}
          </Link>
          {link.accountEmail && <span className="text-body"> · {link.accountEmail}</span>}
        </p>
      )}
      {link.description && <p className="text-body-sm text-body-strong">{link.description}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-label={t('auto.web.accounts.CodebaseTabs.9b3282993c', 'Edit {{value0}}', {
            value0: link.label
          })}
          onClick={() => setEditing(true)}
        >
          <PencilIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.9b3282993cLabel', 'Edit')}
        </Button>
        <DisableOnce
          label={t('auto.web.accounts.CodebaseTabs.d1497b3e5d', 'Disable {{value0}}', {
            value0: link.label
          })}
          question={`Disable the link ${link.label}? You can enable it again.`}
          onConfirm={() => void change(() => api.disableLink(link.id), 'Link disabled.')}
        />
      </div>
    </li>
  )
}

function LinkFields({
  label,
  url,
  note,
  setLabel,
  setUrl,
  setNote,
  idp
}: {
  label: string
  url: string
  note: string
  setLabel: (v: string) => void
  setUrl: (v: string) => void
  setNote: (v: string) => void
  idp: string
}) {
  const t = useTranslate()
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.CodebaseTabs.9defa2c279', 'Label')}
        <input
          id={`${idp}-label`}
          className={fieldClass}
          value={label}
          maxLength={TAB_LIMITS.linkLabel}
          onChange={(e) => setLabel(e.target.value)}
          required
        />
      </label>
      <label className="flex flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.CodebaseTabs.230c9d36f7', 'Address (URL)')}
        <input
          id={`${idp}-url`}
          className={fieldClass}
          value={url}
          maxLength={TAB_LIMITS.linkUrl}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t('auto.web.accounts.CodebaseTabs.12dc65281d', 'https://…')}
          required
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label className="flex flex-col gap-1 text-caption text-body sm:col-span-2">
        {t('auto.web.accounts.CodebaseTabs.c433b167ad', 'Note (optional)')}
        <input
          id={`${idp}-note`}
          className={fieldClass}
          value={note}
          maxLength={TAB_LIMITS.linkNote}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
    </div>
  )
}

function AddLink({
  codebaseId,
  section,
  change
}: {
  codebaseId: string
  section: TabSection
  change: Change
}) {
  const t = useTranslate()
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [note, setNote] = useState('')
  const [account, setAccount] = useState<string | null>(null)
  return (
    <form
      aria-label={t('auto.web.accounts.CodebaseTabs.e62ed6f40b', 'Add a {{value0}} link', {
        value0: SECTION_WORDS[section]
      })}
      className="flex flex-col gap-2 rounded-md border border-dashed border-hairline-control p-3"
      onSubmit={async (e) => {
        e.preventDefault()
        const ok = await change(
          () =>
            api.addLink(codebaseId, {
              section,
              label: label.trim(),
              url: url.trim(),
              description: note.trim(),
              accountId: account
            }),
          'Link added.'
        )
        if (ok) {
          setLabel('')
          setUrl('')
          setNote('')
          setAccount(null)
        }
      }}
    >
      <LinkFields
        label={label}
        url={url}
        note={note}
        setLabel={setLabel}
        setUrl={setUrl}
        setNote={setNote}
        idp={`add-${section}`}
      />
      <div className="grid gap-2 sm:grid-cols-2">
        <AccountPick
          pickKey={`add-${section}`}
          id={`add-${section}`}
          url={url}
          value={account}
          onChange={setAccount}
        />
      </div>
      <div>
        <Button type="submit" size="sm" disabled={!label.trim() || !url.trim()}>
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.ab3d71dcc3', 'Add link')}
        </Button>
      </div>
    </form>
  )
}

// --- Environment variables -----------------------------------------------------------------------------------------------
// (which asks first; a disabled variable is listed only with "Show disabled" and has ONE button, Enable). Values are kept sealed on the Server. Which values may be shown without a tap is decided by the agent (it fails closed: only a framework's public names); nothing here keeps or logs
// a value, and the paste box is emptied when it is used.

const NEW_ENV = '__new-environment__'
/** A form field that is 44 px high on a touch screen, with text large enough not to make a phone zoom. */
const touchField = `${fieldClass} pointer-coarse:h-11 pointer-coarse:text-body-md`
const touchArea = `${areaClass} pointer-coarse:text-body-md`

/** The environment picker both forms use: the sets there are, the ones to start with (Dev, Prod, Preview) that are not yet, and "Another name…". */
function useEnvChoice(subsets: TabsSubset[], preset: string | null) {
  const t = useTranslate()
  const known = subsets.map((s) => s.name)
  const suggestions = ENV_SUGGESTIONS.filter(
    (s) => !known.some((k) => k.toLowerCase() === s.toLowerCase())
  )
  const [choice, setChoice] = useState<string>(preset ?? known[0] ?? ENV_SUGGESTIONS[0])
  const [custom, setCustom] = useState('')
  const environment = (choice === NEW_ENV ? custom : choice).trim()
  const field = (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.CodebaseTabs.51e50bef9c', 'Environment')}
        <select
          data-env-choice
          className={touchField}
          value={choice}
          onChange={(e) => setChoice(e.target.value)}
        >
          {known.map((k) => (
            <option key={`set-${k}`} value={k}>
              {k}
            </option>
          ))}
          {suggestions.map((s) => (
            <option key={`new-${s}`} value={s}>
              {s} {t('auto.web.accounts.CodebaseTabs.83828213a6', '(new)')}
            </option>
          ))}
          <option value={NEW_ENV}>
            {t('auto.web.accounts.CodebaseTabs.980ff35c3b', 'Another name…')}
          </option>
        </select>
      </label>
      {choice === NEW_ENV && (
        <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.CodebaseTabs.d6cd4f1f89', 'Name of the environment')}
          <input
            className={touchField}
            value={custom}
            maxLength={TAB_LIMITS.subsetName}
            onChange={(e) => setCustom(e.target.value)}
            placeholder={t('auto.web.accounts.CodebaseTabs.a9187a14a8', 'Staging')}
            spellCheck={false}
          />
        </label>
      )}
    </div>
  )
  return { environment, field }
}

const noKeyWords = (pc: string | undefined) =>
  pc
    ? `The key file is not on the PC called ${pc}, which serves this page, so values cannot be read or saved here. Nothing has been changed.`
    : 'The key file is not on this PC, so values cannot be read or saved here. Nothing has been changed.'

function EnvPanel({
  codebaseId,
  subsets,
  keyOk,
  pc,
  change
}: {
  codebaseId: string
  subsets: TabsSubset[]
  keyOk: boolean
  pc: string | undefined
  change: Change
}) {
  const t = useTranslate()
  // Which form is open ("+" or the paste box) and which environment it starts on (a set's own "Add" picks it).
  const [form, setForm] = useState<{
    kind: 'add' | 'import'
    env: string | null
    n: number
  } | null>(null)
  const live = subsets.filter((s) => !s.disabled)
  const off = subsets.filter((s) => s.disabled)
  const sets = live
    .map((s, i) => ({ s, i }))
    .sort((a, b) => envRank(a.s.name) - envRank(b.s.name) || a.i - b.i)
    .map((x) => x.s)
  // environment stacked, is the device setting "Show every environment on the Env tab at once". With one environment there is nothing to choose. The choice is kept on this device per codebase (a NAME, never a value).
  const allAtOnce = useShowAllEnvSets()
  const [picked, setPicked] = useState<string | null>(null)
  const switchId = useId()
  const one = !allAtOnce && sets.length > 1
  const chosen = pickEnvironment(
    sets.map((s) => s.name),
    picked,
    readChosenEnv(codebaseId)
  )
  const shown = one ? sets.filter((s) => s.name === chosen) : sets
  const choose = (name: string) => {
    setPicked(name)
    rememberChosenEnv(codebaseId, name)
  }
  const total = live.reduce((n, s) => n + s.vars.filter((v) => !v.disabled).length, 0)
  const open = (kind: 'add' | 'import', env: string | null) =>
    setForm((f) => ({ kind, env, n: (f?.n ?? 0) + 1 }))
  return (
    <div data-env-tab className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <p
          role="status"
          className="min-w-0 basis-full text-body-sm text-body-strong sm:flex-1 sm:basis-auto"
        >
          {total === 0
            ? t('auto.web.accounts.CodebaseTabs.c9fb385143', 'No variables yet.')
            : t(
                'auto.web.accounts.CodebaseTabs.e760af1b08',
                '{{value0}} variable{{value1}} in {{value2}} environment{{value3}}',
                {
                  value0: total,
                  value1: total === 1 ? '' : 's',
                  value2: live.length,
                  value3: live.length === 1 ? '' : 's'
                }
              )}
        </p>
        <Button
          data-env-add
          {...humanOnly}
          disabled={!keyOk}
          onClick={onHuman(() => open('add', one ? chosen : null))}
        >
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.78d94b997e', 'Add variable')}
        </Button>
        <Button
          data-env-import
          {...humanOnly}
          variant="secondary"
          disabled={!keyOk}
          onClick={onHuman(() => open('import', one ? chosen : null))}
        >
          <ClipboardPasteIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.7e5ae43e99', 'Import from .env')}
        </Button>
      </div>
      {one && chosen !== null && (
        <div className="flex flex-col gap-1">
          <label htmlFor={switchId} className="text-caption text-body">
            {t('auto.web.accounts.CodebaseTabs.51e50bef9c', 'Environment')}
          </label>
          <select
            id={switchId}
            data-env-switch
            className={cn(touchField, 'w-full sm:max-w-sm')}
            value={chosen}
            onChange={(e) => choose(e.target.value)}
          >
            {sets.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name} ({s.vars.filter((v) => !v.disabled).length})
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="max-w-[64ch] text-body-sm text-body">
        {t(
          'auto.web.accounts.CodebaseTabs.063132158f',
          'Kept encrypted on the Server. A value stays hidden until you tap Show, and only you, signed in, can show it: no chat or Assistant can.'
        )}
      </p>
      {!keyOk && (
        <p
          role="status"
          data-env-nokey
          className="rounded-md border border-hairline-control px-3 py-2 text-body-sm text-body-strong"
        >
          {noKeyWords(pc)}
        </p>
      )}
      {form?.kind === 'add' && (
        <AddEnv
          key={`add-${form.n}`}
          codebaseId={codebaseId}
          subsets={live}
          preset={form.env}
          change={change}
          onAdded={choose}
          onClose={() => setForm(null)}
        />
      )}
      {form?.kind === 'import' && (
        <ImportEnv
          key={`import-${form.n}`}
          codebaseId={codebaseId}
          subsets={live}
          preset={form.env}
          change={change}
          onAdded={choose}
          onClose={() => setForm(null)}
        />
      )}
      {live.length === 0 && !form && (
        <p className="text-body-sm text-body">
          {t(
            'auto.web.accounts.CodebaseTabs.a630889b74',
            'Press "Add variable" to start, or "Import from .env" to paste a whole file.'
          )}
        </p>
      )}
      {shown.map((s) => (
        <SubsetCard
          key={s.id}
          subset={s}
          keyOk={keyOk}
          pc={pc}
          change={change}
          onAdd={() => open('add', s.name)}
        />
      ))}
      {off.map((s) => (
        <SubsetCard
          key={s.id}
          subset={s}
          keyOk={keyOk}
          pc={pc}
          change={change}
          onAdd={() => open('add', s.name)}
        />
      ))}
    </div>
  )
}

/** The "+": one variable (name, value, environment). The environment is made when it is not there yet. */
function AddEnv({
  codebaseId,
  subsets,
  preset,
  change,
  onAdded,
  onClose
}: {
  codebaseId: string
  subsets: TabsSubset[]
  preset: string | null
  change: Change
  onAdded: (environment: string) => void
  onClose: () => void
}) {
  const t = useTranslate()
  const choice = useEnvChoice(subsets, preset)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  // The name box is focused when the form opens and again after a variable was added (so the next one can be typed at once). An effect does it: the submit handler is handed to onHumanSubmit while the page is drawn,
  // and a ref read inside a function handed on like that is what the lint rule react(refs) refuses.
  const [again, setAgain] = useState(0)
  useEffect(() => {
    nameRef.current?.focus()
  }, [again])
  return (
    <form
      {...humanOnly}
      aria-label={t('auto.web.accounts.CodebaseTabs.717c771427', 'Add a variable')}
      data-env-form
      className="flex flex-col gap-3 rounded-lg border border-hairline-control bg-surface-card p-3 sm:p-4"
      onSubmit={onHumanSubmit(async () => {
        const ok = await change(async () => {
          const r = await api.addEnv(codebaseId, choice.environment, [{ name: name.trim(), value }])
          if (r.added.length === 0)
            throw new Error(
              `${name.trim()} is already in ${choice.environment}. Use Edit on it to change its value.`
            )
        }, 'Variable added.')
        if (ok) {
          setName('')
          setValue('')
          setAgain((n) => n + 1)
          onAdded(choice.environment)
        }
      })}
    >
      <h4 className="text-title-sm text-ink">
        {t('auto.web.accounts.CodebaseTabs.717c771427', 'Add a variable')}
      </h4>
      {choice.field}
      <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.CodebaseTabs.68b82af8a9', 'Name')}
        <input
          ref={nameRef}
          className={touchField}
          value={name}
          maxLength={TAB_LIMITS.varName}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('auto.web.accounts.CodebaseTabs.51affc0fc6', 'DATABASE_URL')}
          required
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
        />
      </label>
      <p data-env-disabled-hint className="-mt-1 text-caption text-body">
        {t(
          'auto.web.accounts.CodebaseTabs.9ffcf48792',
          'A disabled variable that has this name is enabled again with the new value you type here.'
        )}
      </p>
      <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.CodebaseTabs.b89602c166', 'Value')}
        <input
          data-env-add-value
          data-private=""
          className={touchField}
          type={mayShowName(name) ? 'text' : 'password'}
          value={value}
          maxLength={TAB_LIMITS.varValue}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={!name.trim() || !choice.environment}
          onClick={refuseUntrusted}
        >
          <PlusIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.c5f75612d4', 'Add')}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('auto.web.accounts.CodebaseTabs.93c6936dc1', 'Done')}
        </Button>
      </div>
    </form>
  )
}

function ImportEnv({
  codebaseId,
  subsets,
  preset,
  change,
  onAdded,
  onClose
}: {
  codebaseId: string
  subsets: TabsSubset[]
  preset: string | null
  change: Change
  onAdded: (environment: string) => void
  onClose: () => void
}) {
  const t = useTranslate()
  const choice = useEnvChoice(subsets, preset)
  const [text, setText] = useState('')
  const [see, setSee] = useState(false)
  const [report, setReport] = useState<string | null>(null)
  const parsed = useMemo(() => parseEnvText(text), [text])
  const names = parsed.vars.map((v) => v.name)
  return (
    <form
      {...humanOnly}
      aria-label={t('auto.web.accounts.CodebaseTabs.64d1b6be70', 'Import variables from a .env')}
      data-env-form
      className="flex flex-col gap-3 rounded-lg border border-hairline-control bg-surface-card p-3 sm:p-4"
      onSubmit={onHumanSubmit(async () => {
        const ok = await change(async () => {
          const r = await api.addEnv(codebaseId, choice.environment, parsed.vars)
          setReport(
            `Added ${r.added.length} to ${choice.environment}${r.skipped.length > 0 ? `; left alone ${r.skipped.length}: ${r.skipped.map((s) => `${s.name} (${s.why})`).join(', ')}` : ''}.`
          )
        }, 'Imported.')
        if (ok) {
          setText('')
          onAdded(choice.environment)
        }
      })}
    >
      <h4 className="text-title-sm text-ink">
        {t('auto.web.accounts.CodebaseTabs.7e5ae43e99', 'Import from .env')}
      </h4>
      {choice.field}
      <label className="flex min-w-0 flex-col gap-1 text-caption text-body">
        {t(
          'auto.web.accounts.CodebaseTabs.3469313cfe',
          'Paste the lines of your .env file (NAME=VALUE)'
        )}
        <textarea
          data-env-paste
          data-private=""
          className={cn(touchArea, 'font-mono', !see && '[-webkit-text-security:disc]')}
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t(
            'auto.web.accounts.CodebaseTabs.ef6076b660',
            'NODE_ENV=production NEXT_PUBLIC_API_URL="https://example.org"'
          )}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
        />
      </label>
      <div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={touchBtn}
          onClick={() => setSee((s) => !s)}
          aria-pressed={see}
        >
          {see ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          {see
            ? t('auto.web.accounts.CodebaseTabs.e479277df1', 'Hide what I pasted')
            : t('auto.web.accounts.CodebaseTabs.952b535761', 'Show what I pasted')}
        </Button>
      </div>
      {text.trim() !== '' && (
        <div
          data-env-preview
          role="status"
          className="flex flex-col gap-1 text-body-sm text-body-strong"
        >
          <p>
            {names.length} {t('auto.web.accounts.CodebaseTabs.e760af1b08Label', 'variable')}
            {names.length === 1 ? '' : 's'}{' '}
            {t('auto.web.accounts.CodebaseTabs.6c3841615d', 'found')}
            {parsed.skipped.length > 0 &&
              t(
                'auto.web.accounts.CodebaseTabs.c57ac6ffbd',
                '; {{value0}} line{{value1}} skipped ({{value2}})',
                {
                  value0: parsed.skipped.length,
                  value1: parsed.skipped.length === 1 ? '' : 's',
                  value2: parsed.skipped
                    .map((s) => (s.line > 0 ? `line ${s.line}: ${s.why}` : s.why))
                    .join('; ')
                }
              )}
            {parsed.duplicates.length > 0 &&
              t(
                'auto.web.accounts.CodebaseTabs.1714c670b1',
                '; given twice, the last one is used: {{value0}}',
                { value0: parsed.duplicates.join(', ') }
              )}
            .
          </p>
          {names.length > 0 && (
            <p className="font-mono text-code-sm break-all text-body">{names.join(', ')}</p>
          )}
        </div>
      )}
      {report && (
        <p role="status" data-env-report className="text-body-sm text-body-strong">
          {report}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={names.length === 0 || !choice.environment}
          onClick={refuseUntrusted}
        >
          <ClipboardPasteIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.873f30196a', 'Import')}
          {names.length > 0 ? names.length : ''}{' '}
          {t('auto.web.accounts.CodebaseTabs.e760af1b08Label', 'variable')}
          {names.length === 1 ? '' : 's'}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setText('')
            onClose()
          }}
        >
          {t('auto.web.accounts.CodebaseTabs.93c6936dc1', 'Done')}
        </Button>
      </div>
    </form>
  )
}

function SubsetCard({
  subset,
  keyOk,
  pc,
  change,
  onAdd
}: {
  subset: TabsSubset
  keyOk: boolean
  pc: string | undefined
  change: Change
  onAdd: () => void
}) {
  const t = useTranslate()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(subset.name)
  // memory only, for THIS list of variables: when the list is read again (after any change) the values go back to dots, so a changed value is never shown stale.
  const auto = useShowEnvValues()
  const [all, setAll] = useState<{ vars: TabsVar[]; values: Record<string, string> } | null>(null)
  const revealedAll = all !== null && all.vars === subset.vars ? all.values : null
  const hasHidden = subset.vars.some((v) => v.secret)
  const liveVars = subset.vars.filter((v) => !v.disabled)
  const showAll = async () => {
    const vars = subset.vars
    try {
      const r = await api.revealSet(subset.id)
      setAll({ vars, values: r.values })
    } catch (e) {
      toast.error(message(e))
    }
  }
  // Without the setting the values go back to dots after REVEAL_ALL_SECONDS; with it they stay.
  useEffect(() => {
    if (all === null || auto) return
    const hideTimer = setTimeout(() => setAll(null), REVEAL_ALL_SECONDS * 1000)
    return () => clearTimeout(hideTimer)
  }, [all, auto])
  useEffect(() => {
    if (!auto || !keyOk || !hasHidden) return
    let alive = true
    const vars = subset.vars
    void api
      .revealSet(subset.id)
      .then((r) => alive && setAll({ vars, values: r.values }))
      .catch((e) => alive && toast.error(message(e)))
    return () => {
      alive = false
    }
  }, [auto, keyOk, hasHidden, subset.id, subset.vars])
  if (subset.disabled)
    return (
      <section
        aria-label={t('auto.web.accounts.CodebaseTabs.51e50bef9cLabel', 'Environment {{value0}}', {
          value0: subset.name
        })}
        data-disabled-row
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-hairline bg-surface-card p-3 sm:p-4"
      >
        <h4 className="min-w-0 flex-1 text-title-sm text-ink [overflow-wrap:anywhere]">
          {subset.name}
        </h4>
        <span className="text-caption text-body">{disabledWords(subset.disabledAt)}</span>
        <EnableButton
          label={t('auto.web.accounts.CodebaseTabs.227a905f3b', 'Enable {{value0}}', {
            value0: subset.name
          })}
          onConfirm={() => void change(() => api.enableSubset(subset.id), 'Environment enabled.')}
        />
      </section>
    )
  return (
    <section
      aria-label={t('auto.web.accounts.CodebaseTabs.51e50bef9cLabel', 'Environment {{value0}}', {
        value0: subset.name
      })}
      className="flex flex-col gap-3 rounded-lg border border-hairline bg-surface-card p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {renaming ? (
          <form
            {...humanOnly}
            className="flex flex-wrap items-center gap-2"
            onSubmit={onHumanSubmit(async () => {
              if (await change(() => api.renameSubset(subset.id, name.trim()), 'Renamed.'))
                setRenaming(false)
            })}
          >
            <label className="sr-only" htmlFor={`rename-${subset.id}`}>
              {t('auto.web.accounts.CodebaseTabs.d6cd4f1f89', 'Name of the environment')}
            </label>
            <input
              id={`rename-${subset.id}`}
              className={touchField}
              value={name}
              maxLength={TAB_LIMITS.subsetName}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <Button type="submit" size="sm" className={touchBtn} onClick={refuseUntrusted}>
              {t('auto.web.accounts.CodebaseTabs.6116ee77d2', 'Save name')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className={touchBtn}
              onClick={() => setRenaming(false)}
            >
              {t('auto.web.accounts.CodebaseTabs.0b97990d30', 'Cancel')}
            </Button>
          </form>
        ) : (
          <h4 className="text-title-sm text-ink">
            {subset.name}{' '}
            <span className="text-body-sm font-normal text-body">({liveVars.length})</span>
          </h4>
        )}
        {!renaming && (
          <div className="flex flex-wrap items-center gap-2">
            {hasHidden && (
              <Button
                {...humanOnly}
                variant="ghost"
                size="sm"
                className={touchBtn}
                aria-label={
                  revealedAll === null
                    ? t(
                        'auto.web.accounts.CodebaseTabs.508b37a081',
                        'Show all values in {{value0}}',
                        { value0: subset.name }
                      )
                    : t(
                        'auto.web.accounts.CodebaseTabs.11df665971',
                        'Hide all values in {{value0}}',
                        { value0: subset.name }
                      )
                }
                disabled={!keyOk}
                onClick={onHuman(() => (revealedAll === null ? void showAll() : setAll(null)))}
              >
                {revealedAll === null ? <EyeIcon aria-hidden /> : <EyeOffIcon aria-hidden />}
                {revealedAll === null
                  ? t('auto.web.accounts.CodebaseTabs.9bbce81ea3', 'Show all')
                  : t('auto.web.accounts.CodebaseTabs.385ea3e0e7', 'Hide all')}
              </Button>
            )}
            <Button
              {...humanOnly}
              variant="ghost"
              size="sm"
              className={touchBtn}
              aria-label={t(
                'auto.web.accounts.CodebaseTabs.b4c3d5ee54',
                'Add a variable to {{value0}}',
                { value0: subset.name }
              )}
              disabled={!keyOk}
              onClick={onHuman(onAdd)}
            >
              <PlusIcon aria-hidden />
              {t('auto.web.accounts.CodebaseTabs.c5f75612d4', 'Add')}
            </Button>
            <Button
              {...humanOnly}
              variant="secondary"
              size="sm"
              className={touchBtn}
              aria-label={t('auto.web.accounts.CodebaseTabs.aad83c1ab4', 'Rename {{value0}}', {
                value0: subset.name
              })}
              onClick={onHuman(() => setRenaming(true))}
            >
              <PencilIcon aria-hidden />
              {t('auto.web.accounts.CodebaseTabs.aad83c1ab4Label', 'Rename')}
            </Button>
            <DisableOnce
              label={t('auto.web.accounts.CodebaseTabs.d1497b3e5d', 'Disable {{value0}}', {
                value0: subset.name
              })}
              question={`Disable ${subset.name}? Its variables are hidden with it and come back when you enable it.`}
              onConfirm={() =>
                void change(() => api.disableSubset(subset.id), 'Environment disabled.')
              }
            />
          </div>
        )}
      </div>
      {liveVars.length === 0 && (
        <p className="text-body-sm text-body">
          {t('auto.web.accounts.CodebaseTabs.fa5983adb8', 'No variables here yet.')}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-hairline-soft">
        {[...liveVars, ...subset.vars.filter((v) => v.disabled)].map((v) => (
          <VarRow
            key={v.id}
            v={v}
            keyOk={keyOk}
            pc={pc}
            change={change}
            revealed={revealedAll?.[v.id] ?? null}
            onHideRevealed={() =>
              setAll((a) =>
                a === null
                  ? a
                  : {
                      vars: a.vars,
                      values: Object.fromEntries(
                        Object.entries(a.values).filter(([id]) => id !== v.id)
                      )
                    }
              )
            }
          />
        ))}
      </ul>
    </section>
  )
}

function VarRow({
  v,
  keyOk,
  pc,
  change,
  revealed,
  onHideRevealed
}: {
  v: TabsVar
  keyOk: boolean
  pc: string | undefined
  change: Change
  revealed: string | null
  onHideRevealed: () => void
}) {
  const t = useTranslate()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(v.name)
  const [value, setValue] = useState('')
  const [showTyped, setShowTyped] = useState(false)
  const ids = useId()
  const valueId = `${ids}-value`
  const noteId = `${ids}-note`
  const [shown, setShown] = useState<string | null>(null)
  useEffect(() => {
    if (shown === null) return
    const hideTimer = setTimeout(() => setShown(null), REVEAL_SECONDS * 1000)
    return () => clearTimeout(hideTimer)
  }, [shown])
  const secret = v.secret
  const seen = shown ?? revealed
  const reveal = async (): Promise<string | null> => {
    if (seen !== null) return seen
    try {
      const { value: got } = await api.revealVar(v.id)
      setShown(got)
      return got
    } catch (e) {
      toast.error(message(e))
      return null
    }
  }
  const visible = secret ? seen : v.value
  const copy = async () => {
    const got = secret ? await reveal() : v.value
    if (got === null || got === undefined) return
    try {
      await navigator.clipboard.writeText(got)
      toast.success(
        t('auto.web.accounts.CodebaseTabs.d875937960', '{{value0}} copied.', {
          value0: v.name
        })
      )
    } catch {
      toast.error(
        t(
          'auto.web.accounts.CodebaseTabs.dadf90cf24',
          "The copy didn't work here. Select the value and copy it."
        )
      )
    }
  }
  if (v.disabled)
    return (
      <li data-disabled-row className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
        <span className="min-w-0 flex-1 font-mono text-code-sm break-all text-ink">{v.name}</span>
        <span className="text-caption text-body">{disabledWords(v.disabledAt)}</span>
        <EnableButton
          label={t('auto.web.accounts.CodebaseTabs.227a905f3b', 'Enable {{value0}}', {
            value0: v.name
          })}
          onConfirm={() => void change(() => api.enableVar(v.id), 'Variable enabled.')}
        />
      </li>
    )
  if (editing)
    return (
      <li {...humanOnly} className="flex flex-col gap-2 py-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-caption text-body">
            {t('auto.web.accounts.CodebaseTabs.68b82af8a9', 'Name')}
            <input
              className={touchField}
              value={name}
              maxLength={TAB_LIMITS.varName}
              onChange={(e) => setName(e.target.value)}
              required
              spellCheck={false}
              autoCapitalize="none"
            />
          </label>
          <div className="flex min-w-0 flex-col gap-1 text-caption text-body">
            <label htmlFor={valueId}>
              {t('auto.web.accounts.CodebaseTabs.3d4f9bfdeb', 'Replace the value')}
            </label>
            <div className="flex min-w-0 items-center gap-2">
              <input
                id={valueId}
                data-env-edit-value
                data-private=""
                className={cn(touchField, 'flex-1')}
                type={showTyped || mayShowName(name) ? 'text' : 'password'}
                value={value}
                maxLength={TAB_LIMITS.varValue}
                onChange={(e) => setValue(e.target.value)}
                disabled={!keyOk}
                placeholder={
                  keyOk
                    ? t('auto.web.accounts.CodebaseTabs.aae987359b', 'Type the new value')
                    : undefined
                }
                aria-describedby={noteId}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              {!mayShowName(name) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-env-edit-eye
                  className={cn(touchBtn, 'pointer-coarse:min-w-11')}
                  aria-label={
                    showTyped
                      ? t('auto.web.accounts.CodebaseTabs.ddb69a4c46', 'Hide what I typed')
                      : t('auto.web.accounts.CodebaseTabs.9d11cc139a', 'Show what I typed')
                  }
                  aria-pressed={showTyped}
                  disabled={!keyOk}
                  onClick={() => setShowTyped((s) => !s)}
                >
                  {showTyped ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
                </Button>
              )}
            </div>
            {keyOk ? (
              <span id={noteId}>
                {t(
                  'auto.web.accounts.CodebaseTabs.aaf1f286e5',
                  'The current value stays hidden and is not put in this box. Type the whole new value to replace it, or leave this empty to keep the current one.'
                )}
              </span>
            ) : (
              <span id={noteId} role="status" data-env-edit-why className="text-body-strong">
                {t('auto.web.accounts.CodebaseTabs.b1d5db6581', 'This box is off.')}
                {noKeyWords(pc)}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            className={touchBtn}
            disabled={!keyOk}
            aria-describedby={keyOk ? undefined : noteId}
            onClick={onHuman(async () => {
              const patch: { name?: string; value?: string } = {}
              if (name.trim() !== v.name) patch.name = name.trim()
              if (value !== '') patch.value = value
              if (Object.keys(patch).length === 0) return setEditing(false)
              const ok = await change(() => api.updateVar(v.id, patch), 'Variable saved.')
              if (ok) {
                setValue('')
                setShowTyped(false)
                setShown(null)
                setEditing(false)
              }
            })}
          >
            {t('auto.web.accounts.CodebaseTabs.8cf949ba54', 'Save variable')}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className={touchBtn}
            onClick={() => {
              setValue('')
              setShowTyped(false)
              setEditing(false)
            }}
          >
            {t('auto.web.accounts.CodebaseTabs.0b97990d30', 'Cancel')}
          </Button>
        </div>
      </li>
    )
  return (
    <li className="grid gap-2 py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <span className="font-mono text-code-sm break-all text-ink">{v.name}</span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {secret && seen === null ? (
          <span
            aria-label={t('auto.web.accounts.CodebaseTabs.aa5a441391', 'Value hidden')}
            className="font-mono text-code-sm text-body"
          >
            ••••••••
          </span>
        ) : (
          <span
            data-private={secret ? '' : undefined}
            className={cn(
              'min-w-0 break-all text-body-sm text-body-strong',
              (visible === null || visible === '') && 'text-body italic'
            )}
          >
            {visible === null
              ? t('auto.web.accounts.CodebaseTabs.339a89cd68', 'Not readable here')
              : visible === ''
                ? t('auto.web.accounts.CodebaseTabs.e86bb0c94a', '(empty)')
                : visible}
          </span>
        )}
        {secret && (
          <Button
            {...humanOnly}
            variant="ghost"
            size="sm"
            className={touchBtn}
            aria-label={
              seen === null
                ? t('auto.web.accounts.CodebaseTabs.28096047c1', 'Show {{value0}}', {
                    value0: v.name
                  })
                : t('auto.web.accounts.CodebaseTabs.ab60b7c826', 'Hide {{value0}}', {
                    value0: v.name
                  })
            }
            disabled={!keyOk}
            onClick={onHuman(() => {
              if (seen === null) return void reveal()
              setShown(null)
              onHideRevealed()
            })}
          >
            {seen === null ? <EyeIcon aria-hidden /> : <EyeOffIcon aria-hidden />}
            {seen === null
              ? t('auto.web.accounts.CodebaseTabs.28096047c1Label', 'Show')
              : t('auto.web.accounts.CodebaseTabs.ab60b7c826Label', 'Hide')}
          </Button>
        )}
        <Button
          {...humanOnly}
          variant="ghost"
          size="sm"
          className={touchBtn}
          aria-label={t('auto.web.accounts.CodebaseTabs.7726a2a4e0', 'Copy {{value0}}', {
            value0: v.name
          })}
          disabled={!keyOk}
          onClick={onHuman(() => void copy())}
        >
          <CopyIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.7726a2a4e0Label', 'Copy')}
        </Button>
      </span>
      <span className="flex flex-wrap items-center gap-2 sm:justify-end">
        <Button
          {...humanOnly}
          variant="secondary"
          size="sm"
          className={touchBtn}
          aria-label={t('auto.web.accounts.CodebaseTabs.9b3282993c', 'Edit {{value0}}', {
            value0: v.name
          })}
          onClick={onHuman(() => {
            setName(v.name)
            setValue('')
            setEditing(true)
          })}
        >
          <PencilIcon aria-hidden />
          {t('auto.web.accounts.CodebaseTabs.9b3282993cLabel', 'Edit')}
        </Button>
        <DisableOnce
          label={t('auto.web.accounts.CodebaseTabs.d1497b3e5d', 'Disable {{value0}}', {
            value0: v.name
          })}
          question="Disable this variable? You can enable it again."
          onConfirm={() => void change(() => api.disableVar(v.id), 'Variable disabled.')}
        />
      </span>
    </li>
  )
}
