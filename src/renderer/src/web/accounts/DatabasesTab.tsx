import { runWithFinally } from '@/lib/run-with-finally'
import { useEffect, useState } from 'react'
import { ExternalLinkIcon } from 'lucide-react'
import { toast } from './ui/sonner'
import { Button } from './ui/button'
import { ConfirmDialog } from './ui/confirm-dialog'
import { Input } from './ui/input'
import { accountsFetch } from './api'
import { CANNOT_REACH_WORDS, said } from './tabs-http'
import {
  type DatabasesAnswer,
  type FixedDatabase,
  type PingResult
} from '../../../../shared/accounts-tabs/accounts-databases'
import { useTranslate } from '@/i18n/use-translate'

const BASE = '/databases'

/** The saved link of the second database, for the owner's own browser to open: a web address only (http or https), nothing else is ever made a link. */
function webLink(link: string | null | undefined): string | null {
  if (!link) return null
  try {
    const url = new URL(link)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function DatabasesTab() {
  const t = useTranslate()
  const [data, setData] = useState<DatabasesAnswer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState(false)
  useEffect(() => {
    let current = true
    accountsFetch(BASE)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json()
      })
      .then((a: DatabasesAnswer) => current && setData(a))
      .catch(() => current && setError(CANNOT_REACH_WORDS))
    return () => {
      current = false
    }
  }, [])

  const ping = async (key: FixedDatabase['key']) => {
    setBusy(key)
    return runWithFinally(
      async () => {
        try {
          const res = await accountsFetch(`${BASE}/${encodeURIComponent(key)}/ping`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
          })
          const body: PingResult | { error?: string } | null = await res.json().catch(() => null)
          if (!res.ok || !body || !('state' in body)) {
            toast.error(
              said(body) ??
                t('web.accounts.databases.statusError', 'The app answered {{status}}.', {
                  status: res.status
                })
            )
            return
          }
          setData((d) => (d ? { ...d, last: { ...d.last, [key]: body } } : d))
          if (body.state === 'up')
            toast.success(t('auto.web.accounts.DatabasesTab.15128309f0', 'Up.'))
          else toast.error(body.reason ?? t('auto.web.accounts.DatabasesTab.001e122f43', 'Down.'))
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e))
        }
      },
      () => {
        setBusy(null)
      }
    )
  }

  // The owner may add one more database to the list (its name and where it is, kept sealed on this computer) and take it away again.
  const secondCall = async (method: 'PUT' | 'POST', path: string, body: unknown) => {
    const res = await accountsFetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    const answer = (await res.json().catch(() => null)) as
      | DatabasesAnswer
      | { error?: string }
      | null
    if (!res.ok || !answer || !('databases' in answer))
      throw new Error(
        said(answer) ??
          t('web.accounts.databases.statusError', 'The app answered {{status}}.', {
            status: res.status
          })
      )
    setData(answer)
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
        {t('auto.web.accounts.DatabasesTab.e493253c45', 'Loading…')}
      </p>
    )
  return (
    <div className="flex flex-col gap-4">
      {data.databases.map((d: FixedDatabase) => {
        const last = data.last[d.key]
        return (
          <section
            key={d.key}
            aria-label={d.label}
            className="flex flex-col gap-2 rounded-lg border border-hairline bg-surface-card p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-title-sm text-ink">{d.label}</h3>
              <div className="flex gap-2">
                {d.key === 'crm' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy !== null}
                    aria-label={t(
                      'auto.web.accounts.DatabasesTab.eaf408de89',
                      'Remove the {{value0}}',
                      { value0: d.label }
                    )}
                    onClick={() => setRemoving(true)}
                  >
                    {t('auto.web.accounts.DatabasesTab.9446aa6cc3', 'Remove')}
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy !== null}
                  aria-label={t(
                    'auto.web.accounts.DatabasesTab.01cb5ee61a',
                    'Ping the {{value0}}',
                    { value0: d.label }
                  )}
                  onClick={() => void ping(d.key)}
                >
                  {busy === d.key
                    ? t('auto.web.accounts.DatabasesTab.4cac48548a', 'Pinging…')
                    : t('auto.web.accounts.DatabasesTab.4692b8f9cc', 'Ping')}
                </Button>
              </div>
            </div>
            <p className="font-mono text-code-sm break-all text-body-strong">
              {d.host.includes(' ')
                ? t('auto.web.accounts.DatabasesTab.671d001f14', '{{value0}}, port {{value1}}', {
                    value0: d.host,
                    value1: d.port
                  })
                : `${d.host}:${d.port}`}
              {d.schema
                ? t('auto.web.accounts.DatabasesTab.6f9600ea5e', ' · schema {{value0}}', {
                    value0: d.schema
                  })
                : ''}
              {d.ref
                ? t('auto.web.accounts.DatabasesTab.b62dafea2f', ' · project {{value0}}', {
                    value0: d.ref
                  })
                : ''}
            </p>
            {d.key === 'crm' && webLink(data.second?.link) && (
              <p className="text-body-sm">
                <a
                  href={webLink(data.second?.link) ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-1 text-body-strong underline underline-offset-2 [overflow-wrap:anywhere]"
                >
                  <span>{data.second?.link}</span>
                  <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0" />
                  <span className="sr-only">
                    {' '}
                    {t('auto.web.accounts.DatabasesTab.381aadd1e4', '(opens in a new tab)')}
                  </span>
                </a>
              </p>
            )}
            {last?.checked !== d.checks && <p className="text-caption text-body">{d.checks}</p>}
            {last ? (
              <p role="status" aria-live="polite" className="text-body-sm text-body-strong">
                {last.state === 'up'
                  ? t('auto.web.accounts.DatabasesTab.7045dd71a4', 'Up')
                  : t('auto.web.accounts.DatabasesTab.ebfb959bf9', 'Down')}
                {last.latencyMs !== null
                  ? t('auto.web.accounts.DatabasesTab.687ed28b93', ' · {{value0}} ms', {
                      value0: last.latencyMs
                    })
                  : ''}{' '}
                {t('auto.web.accounts.DatabasesTab.79a62759b5', '· checked:')}
                {last.checked}
                {last.reason ? ` · ${last.reason}` : ''}{' '}
                {t('auto.web.accounts.DatabasesTab.4e4b59a408', '· last ping')}
                {clock(last.at)}
              </p>
            ) : (
              <p className="text-caption text-body">
                {t('auto.web.accounts.DatabasesTab.45a3415165', 'Not pinged yet.')}
              </p>
            )}
          </section>
        )
      })}
      {!data.databases.some((d) => d.key === 'crm') &&
        (adding ? (
          <AddDatabaseForm
            onCancel={() => setAdding(false)}
            onSave={async (body) => {
              await secondCall('PUT', '/second', body)
              setAdding(false)
              toast.success(t('auto.web.accounts.DatabasesTab.e54ae16c30', 'Database added.'))
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setAdding(true)}>
              {t('auto.web.accounts.DatabasesTab.234494c60f', 'Add a database')}
            </Button>
          </div>
        ))}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={t(
          'auto.web.accounts.DatabasesTab.9bdc3fd7eb',
          'Remove this database from the list?'
        )}
        detail="Only its entry here is removed. The database itself is not touched."
        action="Remove"
        onConfirm={() => secondCall('POST', '/second/forget', {})}
      />
    </div>
  )
}

const fieldClass =
  'h-9 min-w-0 rounded-md border border-hairline-control bg-surface-card px-3 text-body-sm text-body-strong outline-none focus-visible:outline-2 focus-visible:outline-focus-ring pointer-coarse:h-11'

function AddDatabaseForm({
  onSave,
  onCancel
}: {
  onSave: (body: { name: string; host: string; port: number; url?: string }) => Promise<void>
  onCancel: () => void
}) {
  const t = useTranslate()
  const [name, setName] = useState('')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('5432')
  const [url, setUrl] = useState('')
  const [working, setWorking] = useState(false)
  const ok = name.trim() !== '' && host.trim() !== '' && Number(port) > 0
  return (
    <form
      aria-label={t('auto.web.accounts.DatabasesTab.234494c60f', 'Add a database')}
      className="flex flex-col gap-3 rounded-lg border border-hairline bg-surface-card p-4"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ok || working) return
        setWorking(true)
        onSave({
          name: name.trim(),
          host: host.trim(),
          port: Number(port),
          ...(url.trim() ? { url: url.trim() } : {})
        })
          .catch((err) => toast.error(err instanceof Error ? err.message : String(err)))
          .finally(() => setWorking(false))
      }}
    >
      <h3 className="text-title-sm text-ink">
        {t('auto.web.accounts.DatabasesTab.234494c60f', 'Add a database')}
      </h3>
      <label className="flex flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.DatabasesTab.56b4ef46ba', 'Name')}
        <Input
          className={fieldClass}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.DatabasesTab.f228f001ed', 'Server name')}
          <Input
            className={fieldClass}
            value={host}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setHost(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-body">
          {t('auto.web.accounts.DatabasesTab.65d58ae591', 'Port')}
          <Input
            className={fieldClass}
            inputMode="numeric"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-caption text-body">
        {t('auto.web.accounts.DatabasesTab.4480f3e9a7', 'Link (optional)')}
        <Input
          className={fieldClass}
          type="url"
          placeholder={t('auto.web.accounts.DatabasesTab.41a234f695', 'https://…')}
          value={url}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ok || working}>
          {t('auto.web.accounts.DatabasesTab.8154179d97', 'Add')}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t('auto.web.accounts.DatabasesTab.d2ce8924de', 'Cancel')}
        </Button>
      </div>
    </form>
  )
}
