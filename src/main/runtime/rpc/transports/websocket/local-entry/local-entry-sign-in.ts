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
import type { Attempt, CrmCallGate, SignInLimiter } from './local-entry-limiter'
import type { LocalEntryRuntime } from './local-entry'
import type { OwnerLane } from './local-entry-lane'
import type { OwnerStore, SessionStore } from './local-entry-store'
import type { CrmIdentity } from './local-entry-crm'

const BIND_HASH = /^[A-Za-z0-9_-]{43}$/

export type SignInDeps = {
  store: () => SessionStore
  owners: OwnerStore
  limiter: SignInLimiter
  gate: CrmCallGate
  lane: OwnerLane
  crm: (url: string) => CrmClient
  runtime: () => LocalEntryRuntime | null
  isOwner: (identity: CrmIdentity) => boolean
  endSession: (hash: string) => void
  now: () => number
  readBody: BodyReader
}

export function createSignIn(deps: SignInDeps) {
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
    const owner = deps.owners.owner()
    if (!owner) {
      attempt.release()
      deps.owners.recordPending(result.identity, deps.now())
      return send(response, 403, { code: 'owner_not_confirmed' })
    }
    if (!deps.isOwner(result.identity)) {
      attempt.fail()
      return send(response, 403, { code: 'not_owner' })
    }
    attempt.succeed()
    deps.lane.add(username)
    const handle = deps.store().create(result.identity, result.cookie, result.expiresAt, bindHash)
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
    const inLane = deps.lane.has(username)
    const verdict = deps.limiter.begin(username, inLane)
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
      if (prior) {
        deps.endSession(prior.hash)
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
      return await admit(request, response, result, attempt, username, password, bindHash, cfg)
    } finally {
      attempt.release()
    }
  }
}
