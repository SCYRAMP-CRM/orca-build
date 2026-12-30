// The guest lane of the Accounts page: the sign-in of a person who was given a setup, and the little that goes with it
// (their cookie, the list of people for the owner's give form, the plain words a guest is told when something is wrong).
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { brandText } from '../../../../../../shared/app-brand/app-brand'
import { AccountsHttpError, apiError } from '../../../../../accounts-projects/errors'
import type { GuestSessions } from '../../../../../accounts-projects/guest-sessions'
import { readJsonBody, sendError, sendJson } from '../../../../../accounts-projects/routes'
import type { PersonRow } from '../../../../../../shared/accounts-page/accounts-gifts-types'
import { isLoopbackHostHeader, parseHostHeader } from '../local-entry/local-entry-hosts'
import type { LocalEntry } from '../local-entry/local-entry'
import type { createScreenGate, ScreenSession } from './crm-screen-gate'

export const GUEST_HEADER = 'x-orca-guest'

function guestCookieName(request: IncomingMessage): string {
  const port = parseHostHeader(request.headers.host)?.port
  return isLoopbackHostHeader(request.headers.host)
    ? `orca_ag_${port || '80'}`
    : `__Host-orca_ag_${port || '443'}`
}

export function guestToken(request: IncomingMessage): string | null {
  const name = guestCookieName(request)
  const found = (request.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`))
  return found.length === 1 ? found[0].slice(name.length + 1) : null
}

export function guestCookie(
  request: IncomingMessage,
  value: string,
  maxAgeSeconds: number
): string {
  const secure = isLoopbackHostHeader(request.headers.host) ? '' : ' Secure;'
  return `${guestCookieName(request)}=${value}; Path=/; HttpOnly;${secure} SameSite=Strict; Max-Age=${maxAgeSeconds}`
}

/** What a guest is told when the database side is not in a state to answer: one plain word, not the owner's screens. */
const GUEST_OK = new Set([
  'sign_in_required',
  'not_allowed',
  'not_found',
  'invalid',
  'rate_limited'
])
export const toGuestError = (error: AccountsHttpError): AccountsHttpError =>
  GUEST_OK.has(error.code)
    ? error
    : new AccountsHttpError('unavailable', 'This is not available right now.')

export async function peopleOf(
  gate: ReturnType<typeof createScreenGate>,
  session: ScreenSession
): Promise<PersonRow[]> {
  const response = await gate.requestOrg(session, 'members')
  if (!response.ok) {
    throw new AccountsHttpError('unavailable', 'The list of people could not be read from the CRM.')
  }
  const body = (await response.json()) as { members?: unknown }
  const members = Array.isArray(body.members) ? body.members.slice(0, 2000) : []
  const people: PersonRow[] = []
  for (const member of members as Record<string, unknown>[]) {
    const id = typeof member?.userId === 'string' ? member.userId : ''
    const name = [member?.fullName, member?.username, member?.email].find(
      (value): value is string => typeof value === 'string' && value.trim() !== ''
    )
    if (id && id.length <= 128 && name) {
      people.push({
        id,
        name: name.trim().slice(0, 200),
        email: typeof member.email === 'string' ? member.email.slice(0, 200) : null
      })
    }
  }
  return people.sort((a, b) => a.name.localeCompare(b.name))
}

/** One read of the CRM with the owner's own sign-in (a path under /v1/org/), turned into the plain sentences the page shows. */
export function crmGetOf(
  gate: ReturnType<typeof createScreenGate>,
  session: ScreenSession
): (path: string) => Promise<unknown> {
  return async (path) => {
    let response: Response
    try {
      response = await gate.requestOrg(session, path)
    } catch {
      throw apiError(502, "The CRM can't be reached right now. Nothing was changed in the CRM.")
    }
    const data: unknown = await response.json().catch(() => null)
    if (response.ok) {
      return data
    }
    if (response.status === 401) {
      throw apiError(
        409,
        brandText('Your CRM sign-in has ended: sign in to Orca again. Nothing was changed.')
      )
    }
    if (response.status === 403) {
      throw apiError(403, 'The CRM did not let your account read that.')
    }
    throw apiError(502, `The CRM answered ${response.status}.`)
  }
}

const LOOPBACK = /^(127\.|::1$)/

const plainAddress = (address: string): string => address.replace(/^::ffff:/i, '')

/**
 * Where a sign-in comes from, for the slow-down only (it never lets anybody in): the address of the connection or, when the request
 * came through this computer's own connector (loopback), the one address that connector wrote in the forwarding header. From any
 * other connection the header is not believed.
 */
export function guestSource(request: IncomingMessage): string {
  const direct = request.socket.remoteAddress
  if (!direct) {
    return 'unknown'
  }
  const address = plainAddress(direct)
  const forwarded = request.headers['x-forwarded-for']
  if (LOOPBACK.test(address) && typeof forwarded === 'string') {
    const last = plainAddress(forwarded.split(',').pop()?.trim() ?? '')
    if (isIP(last) !== 0) {
      return last
    }
  }
  return address
}

type LaneEntry = () => Pick<LocalEntry, 'enabled' | 'crmOrigin' | 'verifyOrgMember'> | null

export function createGuestLane(args: { entry: LaneEntry; guests: GuestSessions }) {
  const { entry: entryOf, guests } = args
  /** A place the sign-in is good on (this computer itself, or one listed name), never the public internet. */
  const placeOk = async (request: IncomingMessage): Promise<boolean> =>
    (await entryOf()?.crmOrigin(request)) != null &&
    !(
      request.headers['tailscale-funnel-request'] !== undefined &&
      !isLoopbackHostHeader(request.headers.host)
    )

  async function guestSignIn(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const entry = entryOf()
    if (!entry || !(await placeOk(request))) {
      return sendError(response, new AccountsHttpError('not_allowed'))
    }
    const body = (await readJsonBody(request)) as { username?: unknown; password?: unknown } | null
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!username || username.length > 256 || !password || password.length > 1024) {
      return sendError(
        response,
        new AccountsHttpError('invalid', 'Type your CRM name and password.')
      )
    }
    const source = guestSource(request)
    if (!guests.mayTry(username, source)) {
      return sendError(response, new AccountsHttpError('rate_limited'))
    }
    const person = await entry.verifyOrgMember(username, password)
    if (person === 'rate-limited') {
      return sendError(response, new AccountsHttpError('rate_limited'))
    }
    if (!person) {
      guests.failed(username, source)
      return sendError(
        response,
        new AccountsHttpError('not_allowed', 'That name and password were not accepted.')
      )
    }
    if (person.isOwner) {
      return sendError(
        response,
        new AccountsHttpError(
          'not_allowed',
          brandText("This is the owner's own account. Sign in to Orca itself instead.")
        )
      )
    }
    guests.succeeded(username, source)
    const { token, session } = guests.create({
      personId: person.userId,
      personName: person.displayName
    })
    const maxAge = Math.max(0, Math.floor((session.expiresAt - Date.now()) / 1000))
    sendJson(
      response,
      200,
      {
        ok: true,
        personName: session.personName,
        expiresAt: new Date(session.expiresAt).toISOString()
      },
      { 'Set-Cookie': guestCookie(request, token, maxAge) }
    )
  }

  return { placeOk, signIn: guestSignIn }
}
