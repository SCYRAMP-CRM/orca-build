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
    try {
      const res = await accountsFetch(`${BASE}/${encodeURIComponent(key)}/ping`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      })
      const body = (await res.json().catch(() => null)) as PingResult | { error?: string } | null
      if (!res.ok || !body || !('state' in body))
        throw new Error(said(body) ?? `The app answered ${res.status}.`)
      setData((d) => (d ? { ...d, last: { ...d.last, [key]: body } } : d))
      if (body.state === 'up') toast.success('Up.')
      else toast.error(body.reason ?? 'Down.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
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
      throw new Error(said(answer) ?? `The app answered ${res.status}.`)
    setData(answer)
  }

  if (error)
    return (
      <p role="alert" className="text-body-sm text-error">
        {error}
      </p>
    )
  if (!data) return <p className="text-body-sm text-body">Loading…</p>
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
                    aria-label={`Remove the ${d.label}`}
                    onClick={() => setRemoving(true)}
                  >
                    Remove
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy !== null}
                  aria-label={`Ping the ${d.label}`}
                  onClick={() => void ping(d.key)}
                >
                  {busy === d.key ? 'Pinging…' : 'Ping'}
                </Button>
              </div>
            </div>
            <p className="font-mono text-code-sm break-all text-body-strong">
              {d.host.includes(' ') ? `${d.host}, port ${d.port}` : `${d.host}:${d.port}`}
              {d.schema ? ` · schema ${d.schema}` : ''}
              {d.ref ? ` · project ${d.ref}` : ''}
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
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            )}
            {last?.checked !== d.checks && <p className="text-caption text-body">{d.checks}</p>}
            {last ? (
              <p role="status" aria-live="polite" className="text-body-sm text-body-strong">
                {last.state === 'up' ? 'Up' : 'Down'}
                {last.latencyMs !== null ? ` · ${last.latencyMs} ms` : ''} · checked: {last.checked}
                {last.reason ? ` · ${last.reason}` : ''} · last ping {clock(last.at)}
              </p>
            ) : (
              <p className="text-caption text-body">Not pinged yet.</p>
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
              toast.success('Database added.')
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setAdding(true)}>
              Add a database
            </Button>
          </div>
        ))}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title="Remove this database from the list?"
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
  const [name, setName] = useState('')
  const [host, setHost] = useState('')
  const [port, setPort] = useState('5432')
  const [url, setUrl] = useState('')
  const [working, setWorking] = useState(false)
  const ok = name.trim() !== '' && host.trim() !== '' && Number(port) > 0
  return (
    <form
      aria-label="Add a database"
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
      <h3 className="text-title-sm text-ink">Add a database</h3>
      <label className="flex flex-col gap-1 text-caption text-body">
        Name
        <Input
          className={fieldClass}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label className="flex flex-col gap-1 text-caption text-body">
          Server name
          <Input
            className={fieldClass}
            value={host}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setHost(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-caption text-body">
          Port
          <Input
            className={fieldClass}
            inputMode="numeric"
            value={port}
            onChange={(e) => setPort(e.target.value)}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-caption text-body">
        Link (optional)
        <Input
          className={fieldClass}
          type="url"
          placeholder="https://…"
          value={url}
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ok || working}>
          Add
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
