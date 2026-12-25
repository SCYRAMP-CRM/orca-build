import type { ChatNamesSignInFailure } from '../../shared/chat-names/chat-names-contract'
import { parseCrmChatNames, type CrmChatNames } from './chat-names-crm'

const TIMEOUT_MS = 15_000
// Both go into request headers, so nothing that could start another header is accepted.
const CSRF_TOKEN = /^[A-Za-z0-9._~-]{16,512}$/
const COMPUTER_CODE = /^[A-Za-z0-9._-]{8,200}$/

/** One person's sign-in, for as long as the caller holds it. The session is inside these two values
 *  only: it is never returned, written or logged, and is gone when the caller is done. */
export type SignedInPerson = {
  /** The account's own name, to show who this computer is connected to. */
  name: string
  /** The account's computers and chat names, read with the sign-in. */
  list: CrmChatNames
  /** A new key for one computer in this account, as the CRM's own page makes it. */
  makeComputerCode: () => Promise<{ code: string } | { failure: ChatNamesSignInFailure }>
}

export type SignInToCrm = (
  username: string,
  password: string
) => Promise<SignedInPerson | { failure: ChatNamesSignInFailure }>

function failureOf(status: number): ChatNamesSignInFailure {
  if (status === 400 || status === 401) {
    return 'wrong'
  }
  // A disabled or client-portal account, or one the CRM will not let in from here.
  if (status === 403 || status === 426) {
    return 'not-allowed'
  }
  return status === 429 ? 'too-many' : 'offline'
}

async function ask(url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    })
  } catch {
    return null
  }
}

/** Frees the connection of an answer whose body is not wanted. */
async function drop(response: Response | null): Promise<void> {
  await response?.body?.cancel().catch(() => {})
}

function sessionToken(response: Response): string | null {
  for (const header of response.headers.getSetCookie()) {
    const match = /^crm_token=([A-Za-z0-9._~+/=-]{16,8192})(?:;|$)/.exec(header)
    if (match) {
      return match[1]!
    }
  }
  return null
}

function accountName(body: unknown): string | null {
  const user = (body as { user?: Record<string, unknown> } | null)?.user
  for (const value of [user?.fullName, user?.username, user?.email]) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim().slice(0, 128)
    }
  }
  return null
}

async function field(response: Response, name: string): Promise<string | null> {
  const body: unknown = await response.json().catch(() => null)
  const value = (body as Record<string, unknown> | null)?.[name]
  return typeof value === 'string' ? value : null
}

async function makeCode(
  crm: string,
  cookie: string
): Promise<{ code: string } | { failure: ChatNamesSignInFailure }> {
  const asked = await ask(`${crm}/v1/auth/csrf-token`, {
    headers: { accept: 'application/json', cookie }
  })
  const csrf = asked?.ok ? await field(asked, 'csrfToken') : null
  if (!csrf || !CSRF_TOKEN.test(csrf)) {
    await drop(asked)
    return { failure: 'offline' }
  }
  const made = await ask(`${crm}/v1/org/orca/chat-names/computers`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      cookie: `${cookie}; crm_csrf=${csrf}`,
      'x-csrf-token': csrf
    }
  })
  if (!made?.ok) {
    await drop(made)
    // The CRM allows each person a fixed number of computers and unused codes.
    if (made?.status === 409) {
      return { failure: 'too-many-computers' }
    }
    if (made?.status === 404 || made?.status === 503) {
      return { failure: 'not-set-up' }
    }
    return { failure: made ? failureOf(made.status) : 'offline' }
  }
  const code = await field(made, 'code')
  return code && COMPUTER_CODE.test(code) ? { code } : { failure: 'offline' }
}

/** Signs a person in to the CRM and reads their list. The password is used for this one request. */
export async function signInToCrm(
  crm: string,
  username: string,
  password: string
): ReturnType<SignInToCrm> {
  const login = await ask(`${crm}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ username, password })
  })
  if (!login?.ok) {
    await drop(login)
    return { failure: login ? failureOf(login.status) : 'offline' }
  }
  const token = sessionToken(login)
  const name = accountName(await login.json().catch(() => null)) ?? username
  if (!token) {
    // A proxy or sign-in page answering in the CRM's place.
    return { failure: 'offline' }
  }
  const cookie = `crm_token=${token}`
  const listed = await ask(`${crm}/v1/org/orca/chat-names`, {
    headers: { accept: 'application/json', cookie }
  })
  if (!listed?.ok) {
    await drop(listed)
    if (listed?.status === 401 || listed?.status === 403) {
      return { failure: 'not-allowed' }
    }
    return { failure: listed?.status === 404 || listed?.status === 503 ? 'not-set-up' : 'offline' }
  }
  const list = parseCrmChatNames(await listed.json().catch(() => null))
  return list
    ? { name, list, makeComputerCode: () => makeCode(crm, cookie) }
    : { failure: 'offline' }
}
