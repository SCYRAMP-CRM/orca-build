// What stops a sign-in from being used: its end (for good), or a hold while the CRM cannot be reached (until it says yes again).
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { LocalEntryRuntime } from './local-entry'
import type { CrmIdentity } from './local-entry-crm'
import { cookieOf, send, type LocalEntryConfig } from './local-entry-http'
import type { OwnerCrmCredential } from './local-entry-screen'
import type { SessionStore, StoredSession } from './local-entry-store'

/** Why a saved sign-in ended, as the server log says it. */
export type SignInEndReason =
  | 'signed out'
  | 'signed in again'
  | 'refused by the CRM'
  | 'ran out'
  | 'another owner'
  | 'its CRM credential was not kept'

export function createSessionEnding(args: {
  config: () => Promise<LocalEntryConfig | null>
  store: () => SessionStore
  isOwner: (identity: CrmIdentity) => Promise<boolean>
  runtime: () => LocalEntryRuntime | null
  now: () => number
  /** One line for each change of a sign-in: what and why, with the time. Never a name, address or credential. */
  log: (line: string) => void
}) {
  const { store } = args
  const note = (what: string): void =>
    args.log(`[local-entry] ${new Date(args.now()).toISOString()} a saved sign-in ${what}`)
  const listeners = new Set<(ended: OwnerCrmCredential) => void>()

  const cookieFor = (hash: string): string | null =>
    store()
      .all()
      .find((row) => row.hash === hash)?.cookie ?? null

  function revokeDevices(deviceIds: readonly string[]): void {
    for (const deviceId of deviceIds) {
      args.runtime()?.revoke(deviceId)
    }
  }

  async function tellStopped(
    hash: string,
    session: StoredSession,
    cookie: string | null,
    ending?: 'signing-in-again'
  ): Promise<void> {
    const cfg = await args.config()
    const crmUrl = cfg?.crmUrl
    if (!cookie?.startsWith('crm_token=') || !crmUrl) {
      return
    }
    for (const listener of listeners) {
      try {
        listener({
          id: hash,
          cookie,
          crmUrl,
          serviceUrl: cfg?.subscriptionServiceUrl ?? null,
          displayName: session.displayName,
          ...(session.userId ? { userId: session.userId } : {}),
          ...(ending ? { ending } : {})
        })
      } catch {
        // A listener's fault never stops a sign-out.
      }
    }
  }

  return {
    /** Told, in this process only, when a sign-in stops being usable, with the credential it held (to give leases back). */
    onSessionEnded(listener: (ended: OwnerCrmCredential) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    async endSession(
      hash: string,
      why: SignInEndReason,
      ending?: 'signing-in-again'
    ): Promise<void> {
      const cookie = cookieFor(hash)
      const ended = await store().remove(hash)
      if (ended) {
        note(`ended: ${why}`)
        revokeDevices(ended.deviceIds)
        await tellStopped(hash, ended, cookie, ending)
      }
    },

    /** The CRM said yes to a held sign-in. */
    noteUsableAgain(): void {
      note('is usable again: the CRM confirmed it')
    },

    /**
     * The CRM has not been reached for longer than the grace time. Everything the sign-in opened stops as at its end, but the
     * sign-in itself is kept: its end date does not move, and only the CRM's yes makes it usable again.
     */
    async holdSession(hash: string): Promise<void> {
      const row = store()
        .all()
        .find((candidate) => candidate.hash === hash)
      if (!row || row.session.held) {
        return
      }
      const { deviceIds } = row.session
      const saved = store().update(hash, { held: true, deviceIds: [] })
      note('is held: the CRM was not reached')
      // Stopped at once: a write that fails does not leave the devices connected.
      revokeDevices(deviceIds)
      await Promise.all([saved, tellStopped(hash, row.session, row.cookie)])
    },

    /**
     * Answers a screen's call made with a held sign-in: "the CRM cannot be reached", never "signed out", which would make the
     * page sign out and lose the sign-in. A page load goes on to the screen, which sends it to Orca's own page.
     */
    async answersHeld(
      request: IncomingMessage,
      response: ServerResponse,
      isScreenCall: () => Promise<boolean>
    ): Promise<boolean> {
      if (request.headers['sec-fetch-dest'] === 'document') {
        return false
      }
      await store().ready
      const held = store().heldSession(cookieOf(request), args.now())
      if (!held || !(await args.isOwner(held)) || !(await isScreenCall())) {
        return false
      }
      send(response, 503, { code: 'crm_unavailable', error: 'crm-unavailable' })
      return true
    }
  }
}
