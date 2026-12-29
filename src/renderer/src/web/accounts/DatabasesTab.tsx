import { useEffect, useState } from 'react'
import { toast } from './ui/sonner'
import { Button } from './ui/button'
import { accountsFetch } from './api'
import { CANNOT_REACH_WORDS, said } from './tabs-http'
import {
  type DatabasesAnswer,
  type FixedDatabase,
  type PingResult
} from '../../../../shared/accounts-tabs/accounts-databases'

const BASE = '/databases'
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// The sentence under the tab's blurb. The original names exactly two databases; this server may hold one (or none), and the words say so.
function introWords(count: number): string {
  if (count === 2)
    return 'Two fixed databases. Ping checks each one and says what it checked; nothing is read from either.'
  if (count === 1)
    return 'One database. Ping checks it and says what it checked; nothing is read from it.'
  return 'No database is set up yet.'
}

export function DatabasesTab() {
  const [data, setData] = useState<DatabasesAnswer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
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

  if (error)
    return (
      <p role="alert" className="text-body-sm text-error">
        {error}
      </p>
    )
  if (!data) return <p className="text-body-sm text-body">Loading…</p>
  return (
    <div className="flex flex-col gap-4">
      <p className="text-body-sm text-body">{introWords(data.databases.length)}</p>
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
            <p className="font-mono text-code-sm break-all text-body-strong">
              {d.host}:{d.port}
              {d.schema ? ` · schema ${d.schema}` : ''} · project {d.ref}
            </p>
            <p className="text-caption text-body">{d.checks}</p>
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
    </div>
  )
}
