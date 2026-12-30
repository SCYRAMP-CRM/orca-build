import { useCallback, useEffect, useState } from 'react'
import type {
  CodebaseImportReport,
  CodebaseRow
} from '../../../../shared/accounts-tabs/codebase-accounts'
import { accountsFetch } from './api'
import type { NotConnected } from '../../../../shared/accounts-tabs/email-accounts'
import { translate } from '@/i18n/i18n'

export const CODEBASES_URL = '/codebases'
export const CODEBASES_IMPORT_URL = `${CODEBASES_URL}/import`

export type CodebasesFailure = 'owner' | 'down' | 'other'
const REASONS: readonly NotConnected[] = [
  'not-set-up',
  'package-missing',
  'login',
  'unreachable',
  'no-tables',
  'needs-update'
]

export type CodebasesResult =
  | { ok: true; connected: true; codebases: CodebaseRow[] }
  | { ok: true; connected: false; reason: NotConnected; message: string }
  | { ok: false; why: CodebasesFailure; message: string }

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export async function loadCodebases(
  fetcher: typeof accountsFetch = accountsFetch
): Promise<CodebasesResult> {
  let res: Response
  try {
    res = await fetcher(CODEBASES_URL, { cache: 'no-store' })
  } catch {
    return {
      ok: false,
      why: 'down',
      message: translate(
        'auto.web.accounts.codebases.data.a9d9b19851',
        "The main PC can't be reached right now."
      )
    }
  }
  const body: unknown = await res.json().catch(() => null)
  const said = isObject(body) && typeof body.error === 'string' ? body.error : null
  if (res.ok) {
    if (isObject(body) && body.connected === true && Array.isArray(body.codebases))
      return { ok: true, connected: true, codebases: body.codebases as CodebaseRow[] }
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
        'auto.web.accounts.codebases.data.b1f749b1ab',
        'The app answered with something this page does not understand.'
      )
    }
  }
  if (res.status === 403 && isObject(body) && body.code === 'admin-only')
    return {
      ok: false,
      why: 'owner',
      message: translate(
        'auto.web.accounts.codebases.data.53e2adee50',
        'The codebases are for the owner of this app.'
      )
    }
  if (res.status === 401)
    return {
      ok: false,
      why: 'owner',
      message: translate('auto.web.accounts.codebases.data.5152e6193c', 'Sign in first.')
    }
  if (res.status === 404)
    return {
      ok: false,
      why: 'other',
      message: translate(
        'auto.web.accounts.codebases.data.a060a87e6d',
        'This app has no codebases list yet: it needs a newer build on the main PC.'
      )
    }
  return { ok: false, why: 'other', message: said ?? `The app answered ${res.status}.` }
}

export type CodebasesData = { loading: true } | ({ loading: false } & CodebasesResult)

/** The list, asked when the tab opens, and again on reload() (with the loading state) or refresh() (without: after a copy, so its report stays on screen). */
export function useCodebases(): { data: CodebasesData; reload: () => void; refresh: () => void } {
  const [data, setData] = useState<CodebasesData>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let current = true
    void loadCodebases().then((a) => {
      if (current) setData({ loading: false, ...a })
    })
    return () => {
      current = false
    }
  }, [tick])
  const reload = useCallback(() => {
    setData({ loading: true })
    setTick((n) => n + 1)
  }, [])
  const refresh = useCallback(() => setTick((n) => n + 1), [])
  return { data, reload, refresh }
}

export type CodebaseImportAnswer =
  | { ok: true; report: CodebaseImportReport }
  | { ok: false; message: string }
const REPORT_KEYS = ['mode', 'crm', 'plan', 'planNote', 'done'] as const

export async function runCodebaseImport(
  apply: boolean,
  fetcher: typeof accountsFetch = accountsFetch
): Promise<CodebaseImportAnswer> {
  let res: Response
  try {
    res = await fetcher(CODEBASES_IMPORT_URL, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apply })
    })
  } catch {
    return {
      ok: false,
      message: translate(
        'auto.web.accounts.codebases.data.a9d9b19851',
        "The main PC can't be reached right now."
      )
    }
  }
  const body: unknown = await res.json().catch(() => null)
  if (
    res.ok &&
    isObject(body) &&
    REPORT_KEYS.every((k) => k in body) &&
    isObject(body.crm) &&
    typeof body.crm.codebases === 'number'
  )
    return { ok: true, report: body as unknown as CodebaseImportReport }
  if (res.status === 403 && isObject(body) && body.code === 'admin-only')
    return {
      ok: false,
      message: translate(
        'auto.web.accounts.codebases.data.6b337538fb',
        'The copy is for the owner of this app.'
      )
    }
  return {
    ok: false,
    message:
      isObject(body) && typeof body.error === 'string'
        ? body.error
        : `The app answered ${res.status}.`
  }
}
