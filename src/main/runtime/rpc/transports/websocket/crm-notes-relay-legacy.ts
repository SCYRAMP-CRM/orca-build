import type { IncomingMessage } from 'node:http'
import { CSRF_COOKIE, SESSION_COOKIE, cookieAttributes } from './crm-notes-relay-parts'

/** Set-Cookie lines that end the Notes-only cookies an older version left in a browser; sent at the one sign-out. */
export function legacyNotesCookiesCleared(request: IncomingMessage): string[] {
  return [SESSION_COOKIE, CSRF_COOKIE].map((name) => `${name}=; ${cookieAttributes(request, 0)}`)
}
