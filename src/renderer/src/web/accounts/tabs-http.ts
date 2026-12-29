// What the Email, Accounts and Databases tabs share about the server's answers: a plain sentence for a failure,
// whether the server wrote it as { error } or as { message }, and the same words for "not yours" and "sign in".

export const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export const SIGN_IN_WORDS = 'Sign in through CRM on this app page to continue.'
export const CANNOT_REACH_WORDS = "The main PC can't be reached right now."

/** The server's own sentence for a failure, if it sent one. */
export function said(body: unknown): string | null {
  if (!isObject(body)) return null
  if (typeof body.error === 'string') return body.error
  if (typeof body.message === 'string') return body.message
  return null
}

/** The server refused because the person is not the owner (or not signed in as one). */
export function notOwner(status: number, body: unknown): boolean {
  if (status === 401 || status === 403) return true
  return (
    isObject(body) &&
    (body.code === 'admin-only' || body.code === 'not_allowed' || body.code === 'sign_in_required')
  )
}

/** The server asks for a sign-in (a write by someone not signed in). */
export function wantsSignIn(status: number, body: unknown): boolean {
  return (
    status === 401 &&
    isObject(body) &&
    (body.code === 'sign-in' || body.code === 'sign_in_required')
  )
}
