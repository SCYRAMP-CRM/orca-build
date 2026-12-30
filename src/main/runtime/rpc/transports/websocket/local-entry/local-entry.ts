// Why: on this computer's own loopback addresses a browser opens Orca after a CRM sign-in alone, with no pairing code
// shown or typed. The server asks the CRM who signed in, lets in only the account recorded as this computer's owner,
// and mints the browser's own device credential itself. Switched on by crm-entry.json in the profile folder.
import type { IncomingMessage, ServerResponse } from 'node:http'
import { createCrmClient, type CrmClient, type CrmIdentity } from './local-entry-crm'
import { verifyOrgMember } from './local-entry-members'
import {
  bindMatches,
  createBodyReader,
  type BodyLimits,
  readLocalEntryConfig,
  send
} from './local-entry-http'
import {
  entryAddressOf,
  hostAllowed,
  isEntryHost,
  isLoopbackHostHeader,
  originMatchesHost,
  sameSiteWrite,
  upgradeAllowed
} from './local-entry-hosts'
import { createCrmScreenAccess, type OwnerCrmCredential } from './local-entry-screen'
import { createSignIn } from './local-entry-sign-in'
import { createUpdateRelay, UPDATE_PATH } from './local-entry-update'
import { OwnerLane } from './local-entry-lane'
import { CrmCallGate, SignInLimiter } from './local-entry-limiter'
import { OwnerStore, removeStaleEntryFiles, SessionStore, type Sealer } from './local-entry-store'

import { createEntryActions } from './local-entry-actions'

export const CONNECT_PATH = '/orca-connect'
export const SIGN_IN_PATH = '/orca-crm/sign-in'
export const SIGN_OUT_PATH = '/orca-crm/sign-out'
export const PROFILE_PATH = '/orca-auth/profile'
const POST_PATHS = new Set([CONNECT_PATH, SIGN_IN_PATH, SIGN_OUT_PATH, UPDATE_PATH])
const ENTRY_POST_PATHS = new Set([CONNECT_PATH, SIGN_IN_PATH, SIGN_OUT_PATH])

export type LocalEntryRuntime = {
  mint(endpoint: string, name: string): { pairing: string; deviceId: string } | null
  revoke(deviceId: string): boolean
  /** Connects this computer's chat names and goals to the same CRM account. The password is used once and not kept. */
  connectCrm?(username: string, password: string, crmUrl: string): Promise<unknown>
}

export type LocalEntry = ReturnType<typeof createLocalEntry>
export type { CrmScreenSession, OwnerCrmCredential, OwnerCrmState } from './local-entry-screen'

export function createLocalEntry(args: {
  profile: string
  runtime: () => LocalEntryRuntime | null
  crm?: (url: string) => CrmClient
  sealer?: Sealer | null
  now?: () => number
  bodyLimits?: BodyLimits
  /** Tests give a limiter with a small table. */
  limiter?: SignInLimiter
  /** Where the one line about a claimed computer goes; the server log by default. */
  log?: (line: string) => void
}) {
  const now = args.now ?? Date.now
  const owners = new OwnerStore(args.profile)
  const limiter = args.limiter ?? new SignInLimiter(undefined, now)
  const gate = new CrmCallGate()
  const lane = new OwnerLane(args.profile)
  // Half-written files of this feature that an earlier run left behind (only its own exact names, only old ones).
  const cleanup = removeStaleEntryFiles(args.profile)
  let sessions: SessionStore | null = null
  let crmFor: { url: string; client: CrmClient } | null = null

  // Admission reads the current settings on every request, including upgrades.
  const config = () => readLocalEntryConfig(args.profile)

  const store = (): SessionStore =>
    (sessions ??= new SessionStore(args.profile, args.sealer ?? null))

  function crm(url: string): CrmClient {
    if (crmFor?.url !== url) {
      crmFor = { url, client: (args.crm ?? createCrmClient)(url) }
    }
    return crmFor.client
  }

  const endListeners = new Set<(ended: OwnerCrmCredential) => void>()
  /** When this process began: a restart is not time the CRM was out of reach (see checkSessions). */
  const startedAt = now()

  /** The CRM credential a sign-in holds (in memory, or unsealed from the disk copy), or null when none is held. */
  const credentialOf = (hash: string): string | null =>
    store()
      .all()
      .find((row) => row.hash === hash)?.cookie ?? null

  async function endSession(hash: string, ending?: 'signing-in-again'): Promise<void> {
    const cookie =
      store()
        .all()
        .find((row) => row.hash === hash)?.cookie ?? null
    const ended = await store().remove(hash)
    for (const deviceId of ended?.deviceIds ?? []) {
      args.runtime()?.revoke(deviceId)
    }
    const cfg = await config()
    const crmUrl = cfg?.crmUrl
    if (ended && cookie?.startsWith('crm_token=') && crmUrl) {
      for (const listener of endListeners) {
        try {
          listener({
            id: hash,
            cookie,
            crmUrl,
            serviceUrl: cfg?.subscriptionServiceUrl ?? null,
            displayName: ended.displayName,
            ...(ended.userId ? { userId: ended.userId } : {}),
            ...(ending ? { ending } : {})
          })
        } catch {
          // A listener's fault never stops a sign-out.
        }
      }
    }
  }

  const isOwner = async (identity: CrmIdentity): Promise<boolean> => {
    const owner = await owners.owner()
    return (
      owner !== null &&
      owner.userId === identity.userId &&
      owner.organizationId === identity.organizationId
    )
  }

  const signIn = createSignIn({
    readBody: createBodyReader(args.bodyLimits),
    store,
    owners,
    limiter,
    gate,
    lane,
    crm,
    runtime: args.runtime,
    isOwner,
    endSession,
    now,
    log: args.log ?? ((line) => console.warn(line))
  })

  const updateRelay = createUpdateRelay({
    profile: args.profile,
    block: async () => (await config())?.update
  })

  const crmScreenAccess = createCrmScreenAccess({ config, store, isOwner, endSession, now })

  const { connect, profile, signOut, sessionOf } = createEntryActions({
    runtime: args.runtime,
    store,
    isOwner,
    now,
    endSession,
    credentialOf,
    crm
  })

  return {
    enabled: async (): Promise<boolean> => (await config()) !== null,
    holdsIpv6: async (): Promise<boolean> => (await config())?.holdIpv6 === true,

    /** The names (with port) this server lists for itself in its entry settings, lower case: the places another person can reach it. */
    entryHosts: async (): Promise<readonly string[]> =>
      ((await config())?.hosts ?? []).map((host) => host.toLowerCase()),

    /** The listed name this request was opened on (see entryAddressOf), or null when it was opened on this computer's own address. */
    async openedAddress(request: IncomingMessage): Promise<string | null> {
      const cfg = await config()
      return cfg ? entryAddressOf(request.headers, cfg) : null
    },

    /** True when the request was refused here. Runs before everything else the HTTP port answers. */
    async guard(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
      const cfg = await config()
      if (!cfg) {
        return false
      }
      // No page of another origin may show this one in a frame (click-jacking).
      response.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
      response.setHeader('X-Frame-Options', 'DENY')
      const write = !['GET', 'HEAD', 'OPTIONS'].includes(request.method ?? 'GET')
      if (cfg.strictHosts && !hostAllowed(request.headers.host, cfg)) {
        send(response, 421, { code: 'host_not_allowed' })
        return true
      }
      if (
        write &&
        (isLoopbackHostHeader(request.headers.host) || isEntryHost(request.headers.host, cfg)) &&
        !originMatchesHost(request.headers)
      ) {
        send(response, 403, { code: 'foreign_origin' })
        return true
      }
      return false
    },

    async handles(request: IncomingMessage): Promise<boolean> {
      const path = (request.url ?? '').split('?', 1)[0]
      const cfg = await config()
      if (cfg === null) {
        return false
      }
      // A name from the list gets the sign-in, the connection, the sign-out and the profile; never the repair relay.
      const allowed = isLoopbackHostHeader(request.headers.host)
        ? POST_PATHS
        : isEntryHost(request.headers.host, cfg)
          ? ENTRY_POST_PATHS
          : null
      return (
        allowed !== null &&
        ((request.method === 'POST' && allowed.has(path)) ||
          (request.method === 'GET' && path === PROFILE_PATH))
      )
    },

    /**
     * The CRM credential of this request's sign-in, for server-side callers only (the Notes relay). Good on every address the
     * sign-in itself is good on: this computer's own, or the one listed name it was made on. Never through Funnel.
     */
    async crmToken(request: IncomingMessage): Promise<string | null> {
      const cfg = await config()
      if (cfg === null) {
        return null
      }
      const loopback = isLoopbackHostHeader(request.headers.host)
      if (!loopback && !isEntryHost(request.headers.host, cfg)) {
        return null
      }
      if (!loopback && request.headers['tailscale-funnel-request'] !== undefined) {
        return null
      }
      await store().ready
      const found = sessionOf(request)
      if (
        !found ||
        !(await isOwner(found.session)) ||
        !store().has(found.hash) ||
        !bindMatches(found.session, request)
      ) {
        return null
      }
      const cookie = credentialOf(found.hash)
      return cookie?.startsWith('crm_token=') ? cookie.slice('crm_token='.length) : null
    },

    ...crmScreenAccess,

    /** For the Accounts page's gift lane only (see local-entry-members.ts): is this login a person of the owner's organisation? */
    verifyOrgMember: (username: string, password: string) =>
      verifyOrgMember({ config, owner: () => owners.owner(), crm }, username, password),

    /** Told, in this process only, when a sign-in ends for any reason, with the credential it held (to give leases back). */
    onSessionEnded(listener: (ended: OwnerCrmCredential) => void): () => void {
      endListeners.add(listener)
      return () => endListeners.delete(listener)
    },

    async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
      const cfg = await config()
      if (!cfg) {
        return send(response, 403, { code: 'not_set_up' })
      }
      await store().ready
      if (request.method === 'GET') {
        return profile(request, response)
      }
      // Through Tailscale Funnel (the public internet) nothing opens, whatever the CRM says.
      if (
        request.headers['tailscale-funnel-request'] !== undefined &&
        !isLoopbackHostHeader(request.headers.host)
      ) {
        return send(response, 403, { code: 'not_allowed' })
      }
      if (!cfg || !sameSiteWrite(request.headers)) {
        return send(response, 403, { code: 'foreign_origin' })
      }
      try {
        const path = (request.url ?? '').split('?', 1)[0]
        if (path === UPDATE_PATH) {
          // Needs no sign-in: this is how the owner installs a repair when sign-in itself is broken.
          return await updateRelay(request, response)
        }
        if (path === SIGN_IN_PATH) {
          return await signIn(request, response, cfg)
        }
        if (path === SIGN_OUT_PATH) {
          return await signOut(request, response)
        }
        return await connect(request, response, cfg)
      } catch (error) {
        console.warn(
          '[local-entry] request failed:',
          error instanceof Error ? error.message : String(error)
        )
        if (!response.headersSent) {
          send(response, 500, { code: 'failed' })
        }
      }
    },

    async upgradeAllowed(request: IncomingMessage): Promise<boolean> {
      const cfg = await config()
      return cfg === null || upgradeAllowed(request.headers, cfg)
    },

    /** Ends sessions the CRM, the owner record or the clock no longer stands behind, and removes their devices. */
    async checkSessions(): Promise<void> {
      const cfg = await config()
      if (!cfg) {
        return
      }
      await store().ready
      for (const { hash, session, cookie } of store().all()) {
        if (session.expiresAt <= now() || !(await isOwner(session))) {
          await endSession(hash)
        } else if (cookie) {
          const check = await crm(cfg.crmUrl).verify(cookie)
          if (
            check.status === 'rejected' ||
            (check.status === 'ok' && !(await isOwner(check.identity)))
          ) {
            await endSession(hash)
          } else if (check.status === 'ok') {
            await store().update(hash, { okAt: now() })
          } else if (now() - Math.max(session.okAt, startedAt) > cfg.graceMs) {
            // The CRM could not be asked for longer than the grace time. Time this server was not running does not count.
            await endSession(hash)
          }
        }
      }
    },

    cleanup,
    owners
  }
}
