import { ArrowDownToLine, Package } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'

type BuildStatus = {
  current: string | null
  latest: string | null
  phase: 'idle' | 'staging' | 'restarting' | 'failed'
  message?: string
}

async function requestBuildStatus(
  action: 'status' | 'check' | 'apply',
  signal: AbortSignal,
  commit?: string
): Promise<BuildStatus | null> {
  const query = new URLSearchParams({ action })
  if (commit) {
    query.set('commit', commit)
  }
  const response = await fetch('/orca-update?' + query.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    cache: 'no-store',
    signal
  })
  if (!response.headers.get('content-type')?.startsWith('application/json')) {
    return null
  }
  if (!response.ok) {
    throw new Error('Build update request failed')
  }
  return (await response.json()) as BuildStatus
}

export function BrowserBuildUpdateSegment(): React.JSX.Element | null {
  const t = useTranslate()
  const [status, setStatus] = useState<BuildStatus | null>(null)
  const [open, setOpen] = useState(false)
  const [working, setWorking] = useState(false)
  const [requestFailed, setRequestFailed] = useState(false)
  const [lifetime, setLifetime] = useState<AbortController | null>(null)
  const installing = status?.phase === 'staging' || status?.phase === 'restarting'
  const current = status?.current
  const available = Boolean(status?.latest && status.latest !== status.current)

  useEffect(() => {
    const controller = new AbortController()
    setLifetime(controller)
    void requestBuildStatus('status', controller.signal)
      .then(setStatus)
      .catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!installing || !lifetime) {
      return
    }
    const timer = window.setInterval(() => {
      void requestBuildStatus('status', lifetime.signal)
        .then((next) => {
          if (!next) {
            return
          }
          if (next.phase === 'idle' && next.current !== current) {
            window.location.reload()
            return
          }
          setStatus(next)
        })
        .catch(() => {})
    }, 2_000)
    return () => window.clearInterval(timer)
  }, [installing, lifetime, current])

  if (!status || !lifetime) {
    return null
  }

  async function run(action: 'check' | 'apply', commit?: string): Promise<void> {
    if (!lifetime) {
      return
    }
    setWorking(true)
    setRequestFailed(false)
    try {
      const next = await requestBuildStatus(action, lifetime.signal, commit)
      if (next) {
        setStatus(next)
      } else {
        setRequestFailed(true)
      }
    } catch {
      setRequestFailed(true)
    } finally {
      setWorking(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="xs" className="h-5 shrink-0 gap-1 px-1.5">
          {available ? <ArrowDownToLine aria-hidden /> : <Package aria-hidden />}
          {installing
            ? t('auto.buildUpdate.installing', 'Updating Build…')
            : available
              ? t('auto.buildUpdate.update', 'Update')
              : t('auto.buildUpdate.build', 'Build')}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-72 space-y-3">
        <div className="space-y-1">
          <p className="text-sm font-medium">{t('auto.buildUpdate.title', 'Orca Build')}</p>
          <p className="text-xs text-muted-foreground" role="status">
            {requestFailed
              ? t(
                  'auto.buildUpdate.requestFailed',
                  'Could not reach the update service. Try again.'
                )
              : (status.message ??
                (status.current
                  ? t('auto.buildUpdate.current', 'Installed revision {{revision}}', {
                      revision: status.current.slice(0, 8)
                    })
                  : t('auto.buildUpdate.legacy', 'Original Build installation')))}
          </p>
          {available && !installing ? (
            <p className="text-xs text-muted-foreground">
              {t(
                'auto.buildUpdate.restart',
                'Installing restarts the shared Orca server and may interrupt active agent sessions.'
              )}
            </p>
          ) : null}
        </div>
        {!installing ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={working}
              onClick={() => void run('check')}
            >
              {t('auto.buildUpdate.check', 'Check for updates')}
            </Button>
            {available && status.latest ? (
              <Button
                type="button"
                size="sm"
                disabled={working}
                onClick={() => void run('apply', status.latest ?? undefined)}
              >
                {t('auto.buildUpdate.install', 'Install update')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
