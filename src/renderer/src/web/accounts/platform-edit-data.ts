import { accountsFetch } from './api'
import { CANNOT_REACH_WORDS, isObject, notOwner, said } from './tabs-http'
import { PLATFORMS_PATH } from './platforms-data'

// The platform edit's calls to the server's owner-only routes. A failure is the server's plain sentence; nothing is kept here.

export interface PlatformForm {
  platform: string
  accountType: string
  name: string
  signInEmail: string
  phone: string
  disabled: boolean
  /** The Authenticator fields ('' when none). Never a secret or a code. */
  authenticatorEmail: string
  authenticatorApp: string
  authenticatorNote: string
  /** The Description, present ONLY when it was changed (absent = the stored one is kept). '' clears it. */
  note?: string
  /** The password typed, or null when the box is empty (the stored one is KEPT). It travels only in the body of this one request: never in an address, never kept in this browser, never shown again. */
  password: string | null
}

type Action = 'disable' | 'enable' | 'password/reveal' | 'password/disable' | 'password/enable'

async function send(
  method: 'POST' | 'PUT',
  id: string | null,
  body?: unknown,
  action?: Action
): Promise<unknown> {
  let res: Response
  try {
    res = await accountsFetch(
      id === null
        ? PLATFORMS_PATH
        : `${PLATFORMS_PATH}/${encodeURIComponent(id)}${action ? `/${action}` : ''}`,
      { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }
    )
  } catch {
    throw new Error(CANNOT_REACH_WORDS)
  }
  if (res.ok) return await res.json().catch(() => null)
  const data: unknown = await res.json().catch(() => null)
  if (notOwner(res.status, data)) throw new Error('This is for the owner of this app.')
  throw new Error(said(data) ?? `The app answered ${res.status}.`)
}

export const updatePlatform = (id: string, form: PlatformForm) => send('PUT', id, form)
// An account is switched off and switched on again; the page has no call that takes one away. No body.
export const disablePlatform = (id: string) => send('POST', id, {}, 'disable')
export const enablePlatform = (id: string) => send('POST', id, {}, 'enable')

// The stored password of a platform account. There is no remove: it is disabled and enabled again. Reveal asks the server for the password for this one
// reveal (owner only, refused while it is disabled); the caller shows it for a few seconds and keeps it nowhere. None of these puts a password in an address.
export async function revealPlatformPassword(id: string): Promise<string> {
  const body = await send('POST', id, {}, 'password/reveal')
  if (!isObject(body) || typeof body.password !== 'string')
    throw new Error('The app sent no password.')
  return body.password
}
export const disablePlatformPassword = (id: string) => send('POST', id, {}, 'password/disable')
export const enablePlatformPassword = (id: string) => send('POST', id, {}, 'password/enable')

// Add account: a new platform account made in the app, with its codebases and a note. It also takes the password typed in the form (the `password` of PlatformForm).
export interface PlatformAddForm extends PlatformForm {
  contactName: string
  note: string
  codebases: string[]
}
/** The new account's id (a link can choose it straight away); null when the answer has none. */
export async function createPlatform(form: PlatformAddForm): Promise<string | null> {
  const body = await send('POST', null, form)
  return typeof body === 'object' &&
    body !== null &&
    typeof (body as { id?: unknown }).id === 'string'
    ? (body as { id: string }).id
    : null
}
