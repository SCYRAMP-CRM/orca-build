// Why: the CRM screens (../crm-screen) are served for the person who is signed in through this entry, with that same sign-in.
// They may know who it is and use the CRM credential on the server; the credential never goes to a page.
import type { IncomingMessage } from 'node:http'
import { bindMatches, cookieOf, type LocalEntryConfig } from './local-entry-http'
import { isLoopbackHostHeader, screenPlaceOf } from './local-entry-hosts'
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

/**
 * The owner's CRM sign-in, for this server's own code that acts for the owner with no page in the way (the Claude subscription
 * calls). It leaves this process nowhere: not to a page, a file, a log or another process.
 */
export type OwnerCrmCredential = {
  /** Names the sign-in; the same one keeps the same id. */
  id: string
  cookie: string
  crmUrl: string
  /** The subscription service's address from the settings file, or null when none is set (the feature is off). */
  serviceUrl: string | null
  displayName: string
  userId?: string
  /** Set only when the sign-in ended because the same browser is signing in again (a new sign-in follows, or does not). */
  ending?: 'signing-in-again'
}

export type OwnerCrmState = {
  credential: OwnerCrmCredential | null
  /** A sign-in was kept from before this server started but no browser has shown it since: it is not used yet. */
  waiting: boolean
  /** A subscription service is named in this computer's settings. */
  setUp?: boolean
}

export function createCrmScreenAccess(args: {
  config: () => Promise<LocalEntryConfig | null>
  store: () => SessionStore
  isOwner: (identity: CrmIdentity) => Promise<boolean>
  endSession: (hash: string) => Promise<void>
  now: () => number
}) {
  const live = async (row: { hash: string; session: StoredSession }): Promise<boolean> =>
    (await args.isOwner(row.session)) &&
    row.session.expiresAt > args.now() &&
    !row.session.held &&
    args.store().has(row.hash)
  return {
    async crmSession(request: IncomingMessage): Promise<CrmScreenSession | null> {
      const cfg = await args.config()
      const place = cfg === null ? null : screenPlaceOf(request.headers.host, cfg)
      if (cfg === null || place === null) {
        return null
      }
      // Through Tailscale Funnel (the public internet) nothing opens on a name, whatever the cookie says.
      if (
        request.headers['tailscale-funnel-request'] !== undefined &&
        !isLoopbackHostHeader(request.headers.host)
      ) {
        return null
      }
      await args.store().ready
      const found = args.store().get(cookieOf(request), args.now())
      // A sign-in is good on the one place it was made: this computer itself (no name kept) or exactly one listed name.
      if (!found || found.session.host !== place.sessionHost || !(await live(found))) {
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

    /** The page's own origin for a request the screens accepted (http on this computer, https on a listed name); null when they would refuse it. */
    async crmOrigin(request: IncomingMessage): Promise<string | null> {
      const cfg = await args.config()
      return cfg === null ? null : (screenPlaceOf(request.headers.host, cfg)?.origin ?? null)
    },

    /**
     * The owner's live sign-in that was made, or shown by a browser, since this server started (the newest if there are
     * several). Without one, the newest sign-in kept from before the restart that the CRM has said yes to since, so chats go
     * on with no page open. Until either, `waiting` says one is kept.
     */
    async ownerCrmState(): Promise<OwnerCrmState> {
      const cfg = await args.config()
      if (cfg === null) {
        return { credential: null, waiting: false }
      }
      await args.store().ready
      type Row = { hash: string; session: StoredSession; cookie: string | null }
      let best: Row | null = null
      let confirmed: Row | null = null
      let waiting = false
      // Among those only the CRM vouches for, the sign-in's end decides, not its last check: the choice does not move.
      for (const row of args.store().all()) {
        const held = row.session.held === true
        // A held one is not usable, but what asks may wait for it.
        const kept = held ? { ...row, session: { ...row.session, held: false } } : row
        if (!(await live(kept)) || !row.cookie?.startsWith('crm_token=')) {
          // No credential is held for it (a host that cannot seal one keeps none across a restart): it cannot be used.
          continue
        }
        if (held) {
          waiting = true
          continue
        }
        if (args.store().usedSinceStart(row.hash)) {
          if (!best || row.session.okAt > best.session.okAt) {
            best = row
          }
        } else if (!row.session.restartUse || !args.store().confirmedSinceStart(row.hash)) {
          waiting = true
        } else if (!confirmed || row.session.expiresAt > confirmed.session.expiresAt) {
          confirmed = row
        }
      }
      best ??= confirmed
      return {
        credential: best?.cookie
          ? {
              id: best.hash,
              cookie: best.cookie,
              crmUrl: cfg.crmUrl,
              serviceUrl: cfg.subscriptionServiceUrl,
              displayName: best.session.displayName,
              userId: best.session.userId
            }
          : null,
        waiting: waiting && best === null,
        ...(cfg.subscriptionServiceUrl ? { setUp: true } : {})
      }
    },

    /** False once the sign-in ended for any reason (sign-out, CRM refusal, owner change, expiry). */
    async crmSessionAlive(hash: string): Promise<boolean> {
      await args.store().ready
      const row = args
        .store()
        .all()
        .find((candidate) => candidate.hash === hash)
      return row ? live(row) : false
    },

    /** The CRM screens' own sign-out is the one sign-out: the devices and the CRM session end with it. */
    async endCrmSession(hash: string): Promise<void> {
      await args.endSession(hash)
    }
  }
}
