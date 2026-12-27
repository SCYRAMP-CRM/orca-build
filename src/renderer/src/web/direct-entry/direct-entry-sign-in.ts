import type { DirectEntryPage } from './direct-entry'
import { clearEntryBind, newEntryBind, saveEntryBind } from './local-entry-bind'

export const SIGN_IN_PATH = '/orca-crm/sign-in'

export type LocalSignInResult =
  | { ok: true }
  | {
      ok: false
      code:
        | 'invalid_credentials'
        | 'not_owner'
        | 'owner_unreadable'
        | 'not_local'
        | 'not_set_up'
        | 'too_many_attempts'
        | 'crm_unavailable'
        | 'failed'
      retryAfterSeconds?: number
    }

const KNOWN = new Set([
  'invalid_credentials',
  'not_owner',
  'owner_unreadable',
  'not_local',
  'not_set_up',
  'too_many_attempts',
  'crm_unavailable'
])

/** The owner's CRM sign-in, sent to this page's own host; the answer is only a session cookie and never a code. */
export async function signInToLocalEntry(
  page: DirectEntryPage,
  username: string,
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<LocalSignInResult> {
  try {
    const { bind, bindHash } = await newEntryBind()
    const response = await fetchImpl(`${page.origin}${SIGN_IN_PATH}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, bindHash }),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000)
    })
    if (response.status === 200) {
      saveEntryBind(bind)
      return { ok: true }
    }
    clearEntryBind()
    const body: unknown = await response.json().catch(() => null)
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
    const code = typeof record.code === 'string' && KNOWN.has(record.code) ? record.code : 'failed'
    return {
      ok: false,
      code: code as Exclude<LocalSignInResult, { ok: true }>['code'],
      ...(typeof record.retryAfterSeconds === 'number'
        ? { retryAfterSeconds: record.retryAfterSeconds }
        : {})
    }
  } catch {
    return { ok: false, code: 'failed' }
  }
}
