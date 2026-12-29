// Why: on this computer's own loopback addresses a browser opens Orca after a CRM sign-in alone, with no pairing code
// shown or typed. The server asks the CRM who signed in, lets in only the account recorded as this computer's owner,
// and mints the browser's own device credential itself. Switched on by crm-entry.json in the profile folder.
import { statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { createCrmClient, type CrmClient, type CrmIdentity } from './local-entry-crm'
import { verifyOrgMember } from './local-entry-members'
import {
  bindMatches,
  entryCookie,
  LOCAL_ENTRY_SWITCH_FILE,
  cookieOf,
  createBodyReader,
  type BodyLimits,
  readLocalEntryConfig,
  send,
  type LocalEntryConfig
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
import { legacyNotesCookiesCleared } from '../crm-notes-relay-legacy'
import { createCrmScreenAccess, type OwnerCrmCredential } from './local-entry-screen'
import { createSignIn } from './local-entry-sign-in'
import { createUpdateRelay, UPDATE_PATH } from './local-entry-update'
import { profileOf } from './local-entry-profile'
import { OwnerLane } from './local-entry-lane'
import { CrmCallGate, SignInLimiter } from './local-entry-limiter'
import { OwnerStore, removeStaleEntryFiles, SessionStore, type Sealer } from './local-entry-store'

export const CONNECT_PATH = '/orca-connect'
export const SIGN_IN_PATH = '/orca-crm/sign-in'
export const SIGN_OUT_PATH = '/orca-crm/sign-out'
export const PROFILE_PATH = '/orca-auth/profile'
const POST_PATHS = new Set([CONNECT_PATH, SIGN_IN_PATH, SIGN_OUT_PATH, UPDATE_PATH])
const ENTRY_POST_PATHS = new Set([CONNECT_PATH, SIGN_IN_PATH, SIGN_OUT_PATH])

const RECHECK_MS = 60_000
const MAX_DEVICES_PER_SESSION = 8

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
  removeStaleEntryFiles(args.profile)
  let sessions: SessionStore | null = null
  let configCache: { mtime: number; config: LocalEntryConfig | null } | null = null
  let crmFor: { url: string; client: CrmClient } | null = null

  function config(): LocalEntryConfig | null {
    const path = join(args.profile, LOCAL_ENTRY_SWITCH_FILE)
    let mtime = 0
    try {
      mtime = statSync(path).mtimeMs
    } catch {
      configCache = null
      return null
    }
    if (!configCache || configCache.mtime !== mtime) {
      configCache = { mtime, config: readLocalEntryConfig(args.profile) }
    }
    return configCache.config
  }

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

  function endSession(hash: string, ending?: 'signing-in-again'): void {
    const cookie =
      store()
        .all()
        .find((row) => row.hash === hash)?.cookie ?? null
    const ended = store().remove(hash)
    for (const deviceId of ended?.deviceIds ?? []) {
      args.runtime()?.revoke(deviceId)
    }
    const crmUrl = config()?.crmUrl
    if (ended && cookie?.startsWith('crm_token=') && crmUrl) {
      for (const listener of endListeners) {
        try {
          listener({
            id: hash,
            cookie,
            crmUrl,
            serviceUrl: config()?.subscriptionServiceUrl ?? null,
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

  const isOwner = (identity: CrmIdentity): boolean => {
    const owner = owners.owner()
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

  const updateRelay = createUpdateRelay({ profile: args.profile, block: () => config()?.update })

  const crmScreenAccess = createCrmScreenAccess({ config, store, isOwner, endSession, now })

  /** A request on a name from the configured list (https, never loopback): the CRM sign-in alone opens Orca there for the owner. */
  const onEntryName = (request: IncomingMessage): boolean => {
    const cfg = config()
    return cfg !== null && isEntryHost(request.headers.host, cfg)
  }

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
    if (!isOwner(found.session)) {
      endSession(found.hash)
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
        endSession(found.hash)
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
      store().update(found.hash, { okAt: now() })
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
    for (const old of deviceIds.splice(
      0,
      Math.max(0, deviceIds.length - MAX_DEVICES_PER_SESSION)
    )) {
      runtime?.revoke(old)
    }
    store().update(found.hash, { deviceIds })
    send(response, 200, { access: offer.pairing })
  }

  function profile(request: IncomingMessage, response: ServerResponse): void {
    const found = sessionOf(request)
    // The cookie alone is not enough: a local program that copied it gets nothing, not even a name.
    if (!found || !isOwner(found.session) || !bindMatches(found.session, request)) {
      return send(response, 401, { code: 'sign_in_required' })
    }
    // A sign-in whose CRM credential was not kept (a restart on a host that cannot seal it) cannot open any page. It ends
    // here, so the person gets the one sign-in at once and not a half signed-in page that asks again later in Notes.
    if (credentialOf(found.hash) === null) {
      endSession(found.hash)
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
      endSession(found.hash)
    }
    send(
      response,
      200,
      { ok: true },
      { 'Set-Cookie': [entryCookie(request, '', 0), ...legacyNotesCookiesCleared(request)] }
    )
  }

  return {
    enabled: (): boolean => config() !== null,
    holdsIpv6: (): boolean => config()?.holdIpv6 === true,

    /** The names (with port) this server lists for itself in its entry settings, lower case: the places another person can reach it. */
    entryHosts: (): readonly string[] => (config()?.hosts ?? []).map((host) => host.toLowerCase()),

    /** The listed name this request was opened on (see entryAddressOf), or null when it was opened on this computer's own address. */
    openedAddress(request: IncomingMessage): string | null {
      const cfg = config()
      return cfg ? entryAddressOf(request.headers, cfg) : null
    },

    /** True when the request was refused here. Runs before everything else the HTTP port answers. */
    guard(request: IncomingMessage, response: ServerResponse): boolean {
      const cfg = config()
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

    handles(request: IncomingMessage): boolean {
      const path = (request.url ?? '').split('?', 1)[0]
      if (config() === null) {
        return false
      }
      // A name from the list gets the sign-in, the connection, the sign-out and the profile; never the repair relay.
      const allowed = isLoopbackHostHeader(request.headers.host)
        ? POST_PATHS
        : onEntryName(request)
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
    crmToken(request: IncomingMessage): string | null {
      const cfg = config()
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
      const found = sessionOf(request)
      if (!found || !isOwner(found.session) || !bindMatches(found.session, request)) {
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
      const cfg = config()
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

    upgradeAllowed(request: IncomingMessage): boolean {
      const cfg = config()
      return cfg === null || upgradeAllowed(request.headers, cfg)
    },

    /** Ends sessions the CRM, the owner record or the clock no longer stands behind, and removes their devices. */
    async checkSessions(): Promise<void> {
      const cfg = config()
      if (!cfg) {
        return
      }
      for (const { hash, session, cookie } of store().all()) {
        if (session.expiresAt <= now() || !isOwner(session)) {
          endSession(hash)
        } else if (cookie) {
          const check = await crm(cfg.crmUrl).verify(cookie)
          if (check.status === 'rejected' || (check.status === 'ok' && !isOwner(check.identity))) {
            endSession(hash)
          } else if (check.status === 'ok') {
            store().update(hash, { okAt: now() })
          } else if (now() - Math.max(session.okAt, startedAt) > cfg.graceMs) {
            // The CRM could not be asked for longer than the grace time. Time this server was not running does not count.
            endSession(hash)
          }
        }
      }
    },

    owners
  }
}
