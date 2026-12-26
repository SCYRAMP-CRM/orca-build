// Why: the CRM screens (../crm-screen) are served for the person who is signed in through this entry, with that same sign-in.
// They may know who it is and use the CRM credential on the server; the credential never goes to a page.
import type { IncomingMessage } from 'node:http'
import { bindMatches, cookieOf, type LocalEntryConfig } from './local-entry-http'
import { isLoopbackHostHeader } from './local-entry-hosts'
import type { CrmIdentity } from './local-entry-crm'
import type { SessionStore, StoredSession } from './local-entry-store'

/** What the CRM screens may know about a sign-in. `token` is the CRM credential: it never leaves the server. */
export type CrmScreenSession = {
  hash: string
  token: string
  crmUrl: string
  userId: string
  organizationId: string
  displayName: string
  /** The page's own second value came too. Page and asset loads cannot carry it; the calls must. */
  bound: boolean
}

export function createCrmScreenAccess(args: {
  config: () => LocalEntryConfig | null
  store: () => SessionStore
  isOwner: (identity: CrmIdentity) => boolean
  endSession: (hash: string) => void
  now: () => number
}) {
  const live = (row: { session: StoredSession }): boolean =>
    row.session.expiresAt > args.now() && args.isOwner(row.session)
  return {
    crmSession(request: IncomingMessage): CrmScreenSession | null {
      const cfg = args.config()
      if (cfg === null || !isLoopbackHostHeader(request.headers.host)) {
        return null
      }
      const found = args.store().get(cookieOf(request), args.now())
      if (!found || !args.isOwner(found.session)) {
        return null
      }
      const cookie =
        args
          .store()
          .all()
          .find((row) => row.hash === found.hash)?.cookie ?? null
      if (!cookie?.startsWith('crm_token=')) {
        return null
      }
      return {
        hash: found.hash,
        token: cookie.slice('crm_token='.length),
        crmUrl: cfg.crmUrl,
        userId: found.session.userId,
        organizationId: found.session.organizationId,
        displayName: found.session.displayName,
        bound: bindMatches(found.session, request)
      }
    },

    /** False once the sign-in ended for any reason (sign-out, CRM refusal, owner change, expiry). */
    crmSessionAlive(hash: string): boolean {
      return args
        .store()
        .all()
        .some((row) => row.hash === hash && live(row))
    },

    /** The CRM screens' own sign-out is the one sign-out: the devices and the CRM session end with it. */
    endCrmSession(hash: string): void {
      args.endSession(hash)
    }
  }
}
