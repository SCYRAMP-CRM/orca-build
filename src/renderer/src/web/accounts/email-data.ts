import { useCallback, useEffect, useState } from 'react'
import type {
  EmailAccountRow,
  ImportReport,
  NotConnected
} from '../../../../shared/accounts-tabs/email-accounts'
import { accountsFetch } from './api'
import {
  CANNOT_REACH_WORDS,
  SIGN_IN_WORDS,
  isObject,
  notOwner,
  said,
  wantsSignIn
} from './tabs-http'
import { translate } from '@/i18n/i18n'

// The Email tab's data: the owner's email accounts, read from the Orca server (never a password), and the writes of the add / edit modal.
// Nothing here keeps an answer anywhere but in this page's memory.

export const EMAIL_ACCOUNTS_PATH = '/email'

/** Why there is no answer at all: not the owner's, the main PC can't be reached, an older build, or something else. */
export type EmailFailure = 'owner' | 'down' | 'other'

const REASONS: readonly NotConnected[] = [
  'not-set-up',
  'package-missing',
  'login',
  'unreachable',
  'no-tables',
  'needs-update'
]

export type EmailAnswer =
  | { ok: true; connected: true; accounts: EmailAccountRow[] }
  | { ok: true; connected: false; reason: NotConnected; message: string }
  | { ok: false; why: EmailFailure; message: string }

type Fetcher = (path: string, init?: RequestInit) => Promise<Response>

/**
 * Asks once. `fetcher` is accountsFetch (a test gives its own). Without `disabled` a switched-off account is not in the answer; with it
 * (the page's "Show disabled") the disabled ones come back too, each marked `disabled` and, when it is known, `disabledAt`.
 */
export async function loadEmailAccounts(
  fetcher: Fetcher = accountsFetch,
  opts: { disabled?: boolean } = {}
): Promise<EmailAnswer> {
  let res: Response
  try {
    res = await fetcher(
      opts.disabled === true ? `${EMAIL_ACCOUNTS_PATH}?disabled=1` : EMAIL_ACCOUNTS_PATH
    )
  } catch {
    return { ok: false, why: 'down', message: CANNOT_REACH_WORDS }
  }
  const body: unknown = await res.json().catch(() => null)
  if (res.ok) {
    if (isObject(body) && body.connected === true && Array.isArray(body.accounts))
      return { ok: true, connected: true, accounts: body.accounts as EmailAccountRow[] }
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
        'auto.web.accounts.email.data.0e568c0642',
        'The app answered with something this page does not understand.'
      )
    }
  }
  if (res.status === 403)
    return {
      ok: false,
      why: 'owner',
      message: translate(
        'auto.web.accounts.email.data.4e7a14f383',
        'The email accounts are for the owner of this app.'
      )
    }
  if (res.status === 401)
    return {
      ok: false,
      why: 'owner',
      message: translate('auto.web.accounts.email.data.f125dcccc6', 'Sign in first.')
    }
  if (res.status === 404)
    return {
      ok: false,
      why: 'other',
      message: translate(
        'auto.web.accounts.email.data.080544881e',
        'This app has no email accounts list yet: it needs a newer build on the main PC.'
      )
    }
  return { ok: false, why: 'other', message: said(body) ?? `The app answered ${res.status}.` }
}

export type EmailData = { loading: true } | ({ loading: false } & EmailAnswer)

/** The list, asked when the tab opens, and again on reload() or when "Show disabled" is switched (the old list stays on screen until the new one is there). */
export function useEmailAccounts(showDisabled = false): {
  data: EmailData
  reload: () => void
  refresh: () => void
} {
  const [data, setData] = useState<EmailData>({ loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let current = true
    void loadEmailAccounts(accountsFetch, { disabled: showDisabled }).then((a) => {
      if (current) setData({ loading: false, ...a })
    })
    return () => {
      current = false
    }
  }, [tick, showDisabled])
  // "Check again" shows the loading state, not the old answer, while it runs.
  const reload = useCallback(() => {
    setData({ loading: true })
    setTick((n) => n + 1)
  }, [])
  // After a copy: ask again WITHOUT the loading state, so what is on screen (the copy's report) stays.
  const refresh = useCallback(() => setTick((n) => n + 1), [])
  return { data, reload, refresh }
}

/** The copy from the CRM: `apply` false only counts and compares (nothing is written anywhere); true copies. Only counts come back. */
export const EMAIL_IMPORT_PATH = `${EMAIL_ACCOUNTS_PATH}/import`

export type ImportAnswer = { ok: true; report: ImportReport } | { ok: false; message: string }

const REPORT_KEYS = ['mode', 'crm', 'plan', 'planNote', 'done'] as const

export async function runEmailImport(
  apply: boolean,
  fetcher: Fetcher = accountsFetch
): Promise<ImportAnswer> {
  let res: Response
  try {
    res = await fetcher(EMAIL_IMPORT_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apply })
    })
  } catch {
    return { ok: false, message: CANNOT_REACH_WORDS }
  }
  const body: unknown = await res.json().catch(() => null)
  if (
    res.ok &&
    isObject(body) &&
    REPORT_KEYS.every((k) => k in body) &&
    isObject(body.crm) &&
    typeof body.crm.total === 'number'
  )
    return { ok: true, report: body as unknown as ImportReport }
  if (wantsSignIn(res.status, body)) return { ok: false, message: SIGN_IN_WORDS }
  if (res.status === 403)
    return {
      ok: false,
      message: translate(
        'auto.web.accounts.email.data.07d86c2681',
        'The copy is for the owner of this app.'
      )
    }
  return { ok: false, message: said(body) ?? `The app answered ${res.status}.` }
}

// The email edit modal's writes. Each goes to the server's owner-only route; a failure is the server's plain sentence. The password travels in the request only; nothing here keeps it.

export interface EmailForm {
  address: string
  recoveryEmail: string
  phone: string
  note: string
  disabled: boolean
  password: string | null
  keepNote: boolean
  /** The Authenticator fields ('' when none). Never a secret or a code. */
  authenticatorEmail: string
  authenticatorApp: string
  authenticatorNote: string
}

async function sendEmail(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<void> {
  let res: Response
  try {
    res = await accountsFetch(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {})
    })
  } catch {
    throw new Error(CANNOT_REACH_WORDS)
  }
  if (res.ok) return
  const data: unknown = await res.json().catch(() => null)
  // A signed-out refusal says to sign in, never "this is for the owner of this app".
  if (wantsSignIn(res.status, data)) throw new Error(SIGN_IN_WORDS)
  if (notOwner(res.status, data)) throw new Error('This is for the owner of this app.')
  throw new Error(said(data) ?? `The app answered ${res.status}.`)
}

export const createEmail = (form: EmailForm) => sendEmail('POST', EMAIL_ACCOUNTS_PATH, form)
export const updateEmail = (id: string, form: EmailForm) =>
  sendEmail('PUT', `${EMAIL_ACCOUNTS_PATH}/${encodeURIComponent(id)}`, form)
// An account is switched off and switched on again; the page has no call that takes one away. Both carry no body.
export const disableEmail = (id: string) =>
  sendEmail('POST', `${EMAIL_ACCOUNTS_PATH}/${encodeURIComponent(id)}/disable`)
export const enableEmail = (id: string) =>
  sendEmail('POST', `${EMAIL_ACCOUNTS_PATH}/${encodeURIComponent(id)}/enable`)

/** The password reveal: the server decrypts one row's password for its owner and sends it for this one reveal only; nothing here keeps it. */
export async function revealEmailPassword(id: string): Promise<string> {
  let res: Response
  try {
    res = await accountsFetch(`${EMAIL_ACCOUNTS_PATH}/${encodeURIComponent(id)}/reveal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })
  } catch {
    throw new Error(CANNOT_REACH_WORDS)
  }
  const data: unknown = await res.json().catch(() => null)
  if (wantsSignIn(res.status, data)) throw new Error(SIGN_IN_WORDS)
  if (!res.ok) throw new Error(said(data) ?? `The app answered ${res.status}.`)
  if (!isObject(data) || typeof data.password !== 'string')
    throw new Error('The app answered with something this page does not understand.')
  return data.password
}
