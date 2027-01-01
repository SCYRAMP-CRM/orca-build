// Why: on this computer's own loopback addresses a browser opens Orca after a CRM sign-in alone, with no pairing code
// shown or typed. The server asks the CRM who signed in, lets in only the account recorded as this computer's owner,
// and mints the browser's own device credential itself. Switched on by crm-entry.json in the profile folder.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { CrmClient, CrmIdentity } from './local-entry-crm'
import { bindMatches, entryCookie, cookieOf, send, type LocalEntryConfig } from './local-entry-http'
import { entryAddressOf, isLoopbackHostHeader } from './local-entry-hosts'
import { legacyNotesCookiesCleared } from '../crm-notes-relay-legacy'
import { profileOf } from './local-entry-profile'
import type { SignInEndReason } from './local-entry-session-end'
import type { SessionStore } from './local-entry-store'

import type { LocalEntryRuntime } from './local-entry'
const RECHECK_MS = 60_000
const MAX_DEVICES_PER_SESSION = 8

export function createEntryActions(args: {
  runtime: () => LocalEntryRuntime | null
  store: () => SessionStore
  isOwner: (identity: CrmIdentity) => Promise<boolean>
  now: () => number
  endSession: (hash: string, why: SignInEndReason) => Promise<void>
  signOutSession: (hash: string) => Promise<void>
  credentialOf: (hash: string) => string | null
  crm: (url: string) => CrmClient
}) {
  const { store, isOwner, now, endSession, signOutSession, credentialOf, crm } = args
  /** The sign-in this request carries, only when it was made on this very name (a session is good on one name only). */
  function sessionOf(request: IncomingMessage) {
    const found = store().get(cookieOf(request), now())
    // A session is good on the name it was made on only: a sign-in made on this computer itself (no name kept) is good on
    // this computer's own addresses only, never on a listed name.
    const here = isLoopbackHostHeader(request.headers.host)
      ? undefined
      : request.headers.host?.toLowerCase()
    if (found && found.session.host !== here) {
      return null
    }
    return found
  }

  /** Not "signed out": the page keeps what it needs to come back with this same sign-in. */
  const sendHeld = (response: ServerResponse): void =>
    send(response, 503, { code: 'crm_unavailable' }, { 'Retry-After': 30 })

  async function connect(
    request: IncomingMessage,
    response: ServerResponse,
    cfg: LocalEntryConfig
  ) {
    const found = sessionOf(request)
    if (!found) {
      return send(
        response,
        401,
        { code: 'sign_in_required' },
        { 'Set-Cookie': entryCookie(request, '', 0) }
      )
    }
    if (!(await isOwner(found.session)) || !store().has(found.hash)) {
      await endSession(found.hash, 'another owner')
      return send(
        response,
        403,
        { code: 'not_owner' },
        { 'Set-Cookie': entryCookie(request, '', 0) }
      )
    }
    if (!bindMatches(found.session, request)) {
      return send(response, 401, { code: 'sign_in_required' })
    }
    if (found.session.held) {
      // The minute-by-minute look asks the CRM about it; a page that keeps trying costs nothing there.
      return sendHeld(response)
    }
    // A new device is only made while the CRM still stands behind this sign-in.
    if (now() - found.session.okAt > RECHECK_MS) {
      const cookie =
        store()
          .all()
          .find((row) => row.hash === found.hash)?.cookie ?? null
      const check = cookie
        ? await crm(cfg.crmUrl).verify(cookie)
        : { status: 'unavailable' as const }
      if (check.status === 'rejected') {
        await endSession(found.hash, 'refused by the CRM')
        return send(
          response,
          401,
          { code: 'sign_in_required' },
          { 'Set-Cookie': entryCookie(request, '', 0) }
        )
      }
      if (check.status !== 'ok') {
        return send(response, 503, { code: 'crm_unavailable' })
      }
      await store().update(found.hash, { okAt: now() })
    }
    if (!store().has(found.hash) || found.session.expiresAt <= now()) {
      return send(response, 401, { code: 'sign_in_required' })
    }
    const runtime = args.runtime()
    const host = request.headers.host as string
    // This computer's own address: ws://. A name from the list: wss:// in the name the page was opened on (named by the page,
    // exactly one name of the list; a bridge in front rewrites Host, so the server cannot see it itself).
    const address = isLoopbackHostHeader(host) ? null : entryAddressOf(request.headers, cfg)
    if (!isLoopbackHostHeader(host) && address === null) {
      return send(response, 403, { code: 'foreign_origin' })
    }
    const offer = runtime?.mint(
      address === null ? `ws://${host}` : `wss://${address}`,
      `Browser (${found.session.displayName.slice(0, 40)})`
    )
    if (!offer) {
      return send(response, 503, { code: 'server_not_ready' })
    }
    const deviceIds = [...found.session.deviceIds, offer.deviceId]
    const heldNow = (): boolean => sessionOf(request)?.session.held === true
    if (heldNow()) {
      runtime?.revoke(offer.deviceId)
      return sendHeld(response)
    }
    for (const old of deviceIds.splice(
      0,
      Math.max(0, deviceIds.length - MAX_DEVICES_PER_SESSION)
    )) {
      runtime?.revoke(old)
    }
    try {
      await store().update(found.hash, { deviceIds })
    } catch (error) {
      runtime?.revoke(offer.deviceId)
      throw error
    }
    if (!store().has(found.hash)) {
      runtime?.revoke(offer.deviceId)
      return send(response, 401, { code: 'sign_in_required' })
    }
    if (heldNow()) {
      runtime?.revoke(offer.deviceId)
      return sendHeld(response)
    }
    send(response, 200, { access: offer.pairing })
  }

  async function profile(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const found = sessionOf(request)
    // The cookie alone is not enough: a local program that copied it gets nothing, not even a name.
    if (
      !found ||
      !(await isOwner(found.session)) ||
      !store().has(found.hash) ||
      !bindMatches(found.session, request)
    ) {
      return send(response, 401, { code: 'sign_in_required' })
    }
    if (found.session.held) {
      return sendHeld(response)
    }
    // A sign-in whose CRM credential was not kept (a restart on a host that cannot seal it) cannot open any page. It ends
    // here, so the person gets the one sign-in at once and not a half signed-in page that asks again later in Notes.
    if (credentialOf(found.hash) === null) {
      await endSession(found.hash, 'its CRM credential was not kept')
      return send(
        response,
        401,
        { code: 'sign_in_required' },
        { 'Set-Cookie': entryCookie(request, '', 0) }
      )
    }
    send(response, 200, profileOf(found.session, found.hash))
  }

  async function signOut(request: IncomingMessage, response: ServerResponse) {
    const found = sessionOf(request)
    if (found) {
      if (!bindMatches(found.session, request)) {
        return send(response, 401, { code: 'sign_in_required' })
      }
      await signOutSession(found.hash)
    }
    send(
      response,
      200,
      { ok: true },
      { 'Set-Cookie': [entryCookie(request, '', 0), ...legacyNotesCookiesCleared(request)] }
    )
  }

  return { connect, profile, signOut, sessionOf }
}
