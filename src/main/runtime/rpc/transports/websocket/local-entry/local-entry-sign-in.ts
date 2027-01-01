// Why: the owner's CRM sign-in, with its limits, is the one door in; it lives apart from the other routes.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { CrmClient, CrmLogin } from './local-entry-crm'
import {
  cookieOf,
  entryCookie,
  send,
  type BodyReader,
  type LocalEntryConfig
} from './local-entry-http'
import {
  LOCAL_DOOR,
  type Attempt,
  type CrmCallGate,
  type SignInLimiter
} from './local-entry-limiter'
import type { LocalEntryRuntime } from './local-entry'
import type { SignInEndReason } from './local-entry-session-end'
import type { OwnerLane } from './local-entry-lane'
import type { OwnerStore, SessionStore } from './local-entry-store'
import type { CrmIdentity } from './local-entry-crm'
import { isEntryHost, isLoopbackHostHeader } from './local-entry-hosts'
import { isTrulyLocalRequest } from './local-entry-update'
import { createHash } from 'node:crypto'

const BIND_HASH = /^[A-Za-z0-9_-]{43}$/

export type SignInDeps = {
  store: () => SessionStore
  owners: OwnerStore
  limiter: SignInLimiter
  gate: CrmCallGate
  lane: OwnerLane
  crm: (url: string) => CrmClient
  runtime: () => LocalEntryRuntime | null
  isOwner: (identity: CrmIdentity) => Promise<boolean>
  endSession: (hash: string, why: SignInEndReason, ending?: 'signing-in-again') => Promise<void>
  now: () => number
  readBody: BodyReader
  /** One line into the server log when a computer is claimed. */
  log: (line: string) => void
}

/** A short reference for the log: neither the e-mail nor the name, only a few characters of a hash of the account id. */
const accountRef = (identity: CrmIdentity): string =>
  createHash('sha256').update(identity.userId).digest('hex').slice(0, 8)

export function createSignIn(deps: SignInDeps) {
  // Serialize successful admissions only. A failed persistence attempt must roll back its claim
  // before another sign-in can rely on that owner, without making other logins wait for a CRM call.
  let admitting = Promise.resolve()

  async function admit(
    request: IncomingMessage,
    response: ServerResponse,
    result: Extract<CrmLogin, { status: 'ok' }>,
    attempt: Attempt,
    username: string,
    password: string,
    bindHash: string,
    cfg: LocalEntryConfig
  ) {
    const state = await deps.owners.state()
    // A record that is there but cannot be read is never "no owner": nobody gets in until it is repaired.
    if (state.kind === 'unreadable') {
      attempt.release()
      return send(response, 403, { code: 'owner_unreadable' })
    }
    let claimed: string | null = null
    if (state.kind === 'none') {
      // Headers cannot prove that somebody sits at this computer (a raw TCP forward looks local), so a computer with no
      // owner is claimed only by an account of an organisation its own settings name. No setting: nobody can claim.
      // One answer for "no setting" and "another organisation", so the reply does not tell which it was.
      if (!cfg.claimOrganizations.includes(result.identity.organizationId)) {
        attempt.release()
        return send(response, 403, { code: 'not_set_up' })
      }
      // And only a sign-in made on this computer itself: not a proxy, another site or port, or a tailnet name.
      if (!isTrulyLocalRequest(request)) {
        attempt.release()
        return send(response, 403, { code: 'not_local' })
      }
      const made = await deps.owners.claimRecord(result.identity, deps.now())
      if (made.result === 'claimed') {
        claimed = made.record
        deps.log(
          `[local-entry] this computer is claimed by the first local CRM sign-in (account ${accountRef(result.identity)})`
        )
      }
    }
    // Whoever lost a race for the claim (or meets an owner) must be that owner to get in.
    if (!(await deps.isOwner(result.identity))) {
      attempt.fail()
      return send(response, 403, { code: 'not_owner' })
    }
    attempt.succeed()
    let handle: string
    try {
      await deps.lane.add(username)
      handle = await deps
        .store()
        .create(
          result.identity,
          result.cookie,
          result.expiresAt,
          bindHash,
          isLoopbackHostHeader(request.headers.host)
            ? undefined
            : request.headers.host?.toLowerCase()
        )
    } catch (error) {
      // Takes back only the record this request wrote.
      if (claimed !== null) {
        await deps.owners.unclaim(claimed)
      }
      throw error
    }
    void deps
      .runtime()
      ?.connectCrm?.(username, password, cfg.crmUrl)
      ?.catch(() => {})
    const maxAge = Math.max(0, Math.floor((result.expiresAt - deps.now()) / 1000))
    send(response, 200, { ok: true }, { 'Set-Cookie': entryCookie(request, handle, maxAge) })
  }

  return async function signIn(
    request: IncomingMessage,
    response: ServerResponse,
    cfg: LocalEntryConfig
  ): Promise<void> {
    const body = await deps.readBody(request)
    if (body === 'busy') {
      return send(response, 429, { code: 'busy', retryAfterSeconds: 2 }, { 'Retry-After': 2 })
    }
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    if (!username || username.length > 256 || !password || password.length > 1024) {
      return send(response, 400, { code: 'bad_request' })
    }
    // The page keeps the secret and sends only its SHA-256: a copied cookie alone cannot make a device.
    const bindHash = typeof body?.bindHash === 'string' ? body.bindHash : ''
    if (!BIND_HASH.test(bindHash)) {
      return send(response, 400, { code: 'bad_request' })
    }
    const inLane = await deps.lane.has(username)
    // Tries on a listed name are counted apart from tries made on this computer itself.
    const host = request.headers.host?.toLowerCase() ?? ''
    const door = isTrulyLocalRequest(request)
      ? LOCAL_DOOR
      : isEntryHost(host, cfg)
        ? `name:${host}`
        : 'other'
    const verdict = deps.limiter.begin(username, inLane, door)
    if (!verdict.allowed) {
      return send(
        response,
        429,
        {
          code: verdict.busy ? 'busy' : 'too_many_attempts',
          retryAfterSeconds: verdict.retryAfterSeconds
        },
        { 'Retry-After': verdict.retryAfterSeconds }
      )
    }
    const { attempt } = verdict
    try {
      if (verdict.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, verdict.delayMs))
      }
      const prior = deps.store().get(cookieOf(request))
      // This browser is signing in again: whoever holds the old sign-in (a voice talk) may wait for the new one.
      const endPrior = async (): Promise<void> => {
        if (prior) {
          await deps.endSession(prior.hash, 'signed in again', 'signing-in-again')
        }
      }
      // A held one is kept until the new sign-in has worked: with the CRM out of reach it would be lost for nothing.
      if (!prior?.session.held) {
        await endPrior()
      }
      const release = await deps.gate.acquire(inLane)
      if (!release) {
        attempt.release()
        return send(response, 429, { code: 'busy', retryAfterSeconds: 2 }, { 'Retry-After': 2 })
      }
      let result: Awaited<ReturnType<CrmClient['login']>>
      try {
        result = await deps.crm(cfg.crmUrl).login(username, password)
      } finally {
        release()
      }
      if (result.status === 'invalid' || result.status === 'forbidden') {
        attempt.fail()
        return send(response, result.status === 'invalid' ? 401 : 403, {
          code: result.status === 'invalid' ? 'invalid_credentials' : 'crm_refused'
        })
      }
      if (result.status === 'rate-limited') {
        attempt.release()
        return send(response, 429, { code: 'crm_rate_limited' })
      }
      if (result.status !== 'ok') {
        attempt.release()
        return send(response, 503, { code: 'crm_unavailable' })
      }
      if (prior?.session.held) {
        await endPrior()
      }
      const next = admitting.then(() =>
        admit(request, response, result, attempt, username, password, bindHash, cfg)
      )
      admitting = next.catch(() => {})
      return await next
    } finally {
      attempt.release()
    }
  }
}
