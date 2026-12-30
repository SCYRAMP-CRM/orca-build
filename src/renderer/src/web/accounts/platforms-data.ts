import { useCallback, useEffect, useState } from 'react'
import type { NotConnected } from '../../../../shared/accounts-tabs/email-accounts'
import type { PlatformAccountRow } from '../../../../shared/accounts-tabs/platform-accounts'
import { accountsFetch } from './api'
import { CANNOT_REACH_WORDS, isObject, said } from './tabs-http'
import { translate } from '@/i18n/i18n'

// The Accounts tab's data: the platform accounts, with the codebases each is connected to and no password, read from the Orca server.

export const PLATFORMS_PATH = '/platforms'

export type PlatformsFailure = 'owner' | 'down' | 'other'
const REASONS: readonly NotConnected[] = [
  'not-set-up',
  'package-missing',
  'login',
  'unreachable',
  'no-tables',
  'needs-update'
]

export type PlatformsResult =
  | { ok: true; connected: true; accounts: PlatformAccountRow[] }
  | { ok: true; connected: false; reason: NotConnected; message: string }
  | { ok: false; why: PlatformsFailure; message: string }

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>

/** Without `disabled` a switched-off account is not in the answer; with it (the page's "Show disabled") the disabled ones come back too, each marked `disabled` and, when known, `disabledAt`. */
export async function loadPlatforms(
  fetcher: Fetcher = accountsFetch,
  opts: { disabled?: boolean } = {}
): Promise<PlatformsResult> {
  let res: Response
  try {
    res = await fetcher(opts.disabled === true ? `${PLATFORMS_PATH}?disabled=1` : PLATFORMS_PATH)
  } catch {
    return { ok: false, why: 'down', message: CANNOT_REACH_WORDS }
  }
  const body: unknown = await res.json().catch(() => null)
  if (res.ok) {
    if (isObject(body) && body.connected === true && Array.isArray(body.accounts))
      return { ok: true, connected: true, accounts: body.accounts as PlatformAccountRow[] }
    if (
      isObject(body) &&
      body.connected === false &&
      typeof body.reason === 'string' &&
      (REASONS as readonly string[]).includes(body.reason) &&
      typeof body.message === 'string'
    ) {
      return {
        ok: true,
        connected: false,
        reason: body.reason as NotConnected,
        message: body.message
      }
    }
    return {
      ok: false,
      why: 'other',
      message: translate(
        'auto.web.accounts.platforms.data.eb7b821501',
        'The app answered with something this page does not understand.'
      )
    }
  }
  if (res.status === 403)
    return {
      ok: false,
      why: 'owner',
      message: translate(
        'auto.web.accounts.platforms.data.b0e4fb971a',
        'The accounts are for the owner of this app.'
      )
    }
  if (res.status === 401)
    return {
      ok: false,
      why: 'owner',
      message: translate('auto.web.accounts.platforms.data.1e62e5aa80', 'Sign in first.')
    }
  if (res.status === 404)
    return {
      ok: false,
      why: 'other',
      message: translate(
        'auto.web.accounts.platforms.data.c0ccc223e8',
        'This app has no accounts list yet: it needs a newer build on the main PC.'
      )
    }
  return { ok: false, why: 'other', message: said(body) ?? `The app answered ${res.status}.` }
}

export type PlatformsData = { loading: true } | ({ loading: false } & PlatformsResult)

/** The list, asked when the tab opens, and again on reload() (with the loading state), refresh() (without: after a copy, so its report stays on screen) or when "Show disabled" is switched. */
export function usePlatforms(showDisabled = false): {
  data: PlatformsData
  reload: () => void
  refresh: () => void
} {
  const [data, setData] = useState<PlatformsData>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let current = true
    void loadPlatforms(accountsFetch, { disabled: showDisabled }).then((a) => {
      if (current) setData({ loading: false, ...a })
    })
    return () => {
      current = false
    }
  }, [tick, showDisabled])
  const reload = useCallback(() => {
    setData({ loading: true })
    setTick((n) => n + 1)
  }, [])
  const refresh = useCallback(() => setTick((n) => n + 1), [])
  return { data, reload, refresh }
}
