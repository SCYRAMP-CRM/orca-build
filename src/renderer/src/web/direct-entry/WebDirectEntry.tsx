import { useEffect, useEffectEvent, useState } from 'react'
import { Loader2, Server } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { connectDirectEntry } from './direct-entry-connect'
import type { EntryFailureReason } from './direct-entry'
import { WebCrmSignIn, WebCrmUnreachable } from './WebCrmSignIn'
import { crmBrowserGateEnabled } from '../routes/crm-profile-store'

// Why bounded: a busy host is asked again on its own Retry-After a few times, then the normal card decides.
const MAX_BUSY_RETRIES = 3

type WebDirectEntryProps = {
  onConnected: () => void
}

// A host that signs in with its own page (the Dev connector) is sent there; once per minute at most, so a host that keeps
// refusing shows its reason instead of looping.
const REAUTH_KEY = 'orca-entry-reauth-at'
function goToHostSignIn(): boolean {
  try {
    const at = Number(sessionStorage.getItem(REAUTH_KEY) ?? 0)
    if (Date.now() - at < 60_000) {
      return false
    }
    sessionStorage.setItem(REAUTH_KEY, String(Date.now()))
  } catch {
    return false
  }
  window.location.replace('/orca-sign-in?reauth=1')
  return true
}

/** The one screen of a browser with no connection yet: it connects, shows the CRM sign-in, or says plainly what is wrong with a Try again. Never a place to type a code. */
export function WebDirectEntry({ onConnected }: WebDirectEntryProps): React.JSX.Element {
  const t = useTranslate()
  const [busySeconds, setBusySeconds] = useState<number | null>(null)
  // What the host said was wrong, so neither the wait nor the last screen blames the CRM when it is something else.
  const [reason, setReason] = useState<EntryFailureReason | undefined>(undefined)
  const [retry, setRetry] = useState(0)
  const [needsSignIn, setNeedsSignIn] = useState(false)
  const [unreachable, setUnreachable] = useState(false)

  const connected = useEffectEvent(onConnected)
  const hostSignIn = useEffectEvent(() => {
    if (crmBrowserGateEnabled() && goToHostSignIn()) {
      return
    }
    setNeedsSignIn(!crmBrowserGateEnabled())
    setUnreachable(crmBrowserGateEnabled())
  })

  useEffect(() => {
    let cancelled = false
    void connectDirectEntry(window.location).then((attempt) => {
      if (cancelled) {
        return
      }
      if (attempt.kind === 'connected') {
        connected()
      } else if (attempt.kind === 'sign-in') {
        hostSignIn()
      } else if (attempt.kind === 'busy' && retry < MAX_BUSY_RETRIES) {
        setReason(attempt.reason)
        setBusySeconds(attempt.retryAfterSeconds)
      } else {
        // Never a pairing code: say what is wrong, and let the person retry.
        setReason('reason' in attempt ? attempt.reason : undefined)
        setUnreachable(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [retry])

  useEffect(() => {
    if (busySeconds === null) {
      return
    }
    const timer = setTimeout(() => {
      if (busySeconds <= 1) {
        setBusySeconds(null)
        setRetry((count) => count + 1)
      } else {
        setBusySeconds(busySeconds - 1)
      }
    }, 1000)
    return () => clearTimeout(timer)
  }, [busySeconds])

  if (unreachable) {
    return (
      <WebCrmUnreachable
        reason={reason}
        onRetry={() => {
          setUnreachable(false)
          setBusySeconds(null)
          setRetry((count) => count + 1)
        }}
      />
    )
  }

  if (needsSignIn) {
    return (
      <WebCrmSignIn
        onSignedIn={() => {
          setNeedsSignIn(false)
          setRetry((count) => count + 1)
        }}
      />
    )
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-background px-4 py-6 text-foreground">
      <div className="flex w-full max-w-[520px] items-center gap-3 rounded-lg border border-border bg-card p-5 shadow-sm">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted">
          <Server size={18} aria-hidden />
        </div>
        <p className="min-w-0 flex-1 text-sm leading-5" role="status">
          {busySeconds === null
            ? t('web.directEntry.connecting', 'Connecting to this Orca server…')
            : reason === 'helper_needs_admin'
              ? t(
                  'web.directEntry.waitingForLink',
                  'Another pairing link on this computer is unused and in the way. Trying again in {{seconds}} s…',
                  { seconds: busySeconds }
                )
              : reason === 'rate_limited'
                ? t(
                    'web.directEntry.tooManyTries',
                    'Too many tries in a short time. Trying again in {{seconds}} s…',
                    { seconds: busySeconds }
                  )
                : reason === 'crm_unavailable'
                  ? t(
                      'web.directEntry.crmDown',
                      'The CRM cannot be reached. Trying again in {{seconds}} s…',
                      { seconds: busySeconds }
                    )
                  : t(
                      'web.directEntry.busy',
                      'This Orca server is busy. Trying again in {{seconds}} s…',
                      { seconds: busySeconds }
                    )}
        </p>
        <Loader2 size={16} className="shrink-0 animate-spin text-muted-foreground" aria-hidden />
      </div>
    </div>
  )
}
