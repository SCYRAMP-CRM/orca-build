// The one connection this server keeps open to the subscription service (server-sent events, GET <service>/v1/org/claude-pool/events). The service says on it
// which chats must stop or move at once; each message is only a reason to ask the service (the caller checks before acting), so a
// message that is wrong, late or lost does no harm: the check before each message and every few minutes stays as the fallback.

import {
  CLAUDE_SUBSCRIPTION_POOL_PATH,
  type ClaudeSubscriptionCredential
} from './claude-subscription-broker-client'
import type { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import { retryAfterOf } from './claude-subscription-retry-after'

export { retryAfterOf }

/** Silence this long (the service sends a ping comment every 15 s) means the connection is gone. */
export const CLAUDE_SUBSCRIPTION_EVENTS_SILENCE_MS = 45_000
const FIRST_WAIT_MS = 1_000
/** A connection that stayed up this long was a good one: the waits start over after it. */
const GOOD_CONNECTION_MS = 30_000
const LAST_WAIT_MS = 30_000
/** The service closed it after an `end` event: the next connection is made soon, after a short random wait. */
const AFTER_END_MS = 2_000
const MAX_MESSAGE_BYTES = 8_192

export type ClaudeSubscriptionEvent =
  | { type: 'switch'; leaseId: string; reason: string | null; stopNow: boolean }
  | { type: 'stop'; leaseId: string; reason: string | null; code?: string }

/** One event of the stream as plain text lines, or null for a keep-alive, a hello or something unknown. */
export function readClaudeSubscriptionEvent(
  name: string,
  data: string
): ClaudeSubscriptionEvent | { type: 'end'; reason: string } | null {
  try {
    const body = JSON.parse(data) as Record<string, unknown>
    const reason = typeof body.reason === 'string' ? body.reason : null
    if ((name === 'switch' || name === 'stop') && typeof body.leaseId === 'string') {
      return name === 'switch'
        ? { type: 'switch', leaseId: body.leaseId, reason, stopNow: body.stopNow === true }
        : {
            type: 'stop',
            leaseId: body.leaseId,
            reason,
            ...(typeof body.code === 'string' ? { code: body.code } : {})
          }
    }
    return name === 'end' ? { type: 'end', reason: reason ?? 'unknown' } : null
  } catch {
    return null
  }
}

/** Splits a text stream into events, keeping what is cut off between two reads. Comment lines (": ping") are only life signs. */
export class ClaudeSubscriptionEventParser {
  private rest = ''
  private name = ''
  private data = ''

  push(text: string): { name: string; data: string }[] {
    this.rest += text
    if (this.rest.length > MAX_MESSAGE_BYTES * 4) {
      this.rest = ''
      this.name = ''
      this.data = ''
      return []
    }
    const events: { name: string; data: string }[] = []
    let at: number
    while ((at = this.rest.indexOf('\n')) >= 0) {
      const line = this.rest.slice(0, at).replace(/\r$/, '')
      this.rest = this.rest.slice(at + 1)
      if (line === '') {
        if (this.name || this.data) {
          events.push({ name: this.name || 'message', data: this.data })
        }
        this.name = ''
        this.data = ''
      } else if (line.startsWith('event:')) {
        this.name = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        this.data += (this.data ? '\n' : '') + line.slice(5).trimStart()
      }
    }
    return events
  }
}

export type ClaudeSubscriptionEventsDeps = {
  fetch: typeof fetch
  credential: () =>
    | ClaudeSubscriptionCredential
    | null
    | Promise<ClaudeSubscriptionCredential | null>
  /** This computer's name, the same one the leases are taken with: the service then tells only about this computer's chats. */
  computer?: () => string
  passes: ClaudeSubscriptionPasses
  onEvent: (event: ClaudeSubscriptionEvent) => void
  random?: () => number
  silenceMs?: number
  /** The service ended the connection with `not_allowed`, or refused a new one with 403: the person has no right now. The
   *  connection stays shut until `resume` (a lease taken, or an answer that says access is back). */
  onNotAllowed?: () => void
}

export class ClaudeSubscriptionEvents {
  private wanted = false
  private running = false
  private retry: ReturnType<typeof setTimeout> | null = null
  private waitMs = FIRST_WAIT_MS
  private controller: AbortController | null = null
  /** What the service asked for with Retry-After on its last refusal, in ms (0: nothing). */
  private retryAfterMs = 0
  /** Counts connections made, for tests and the report. */
  opened = 0
  /** True after `not_allowed`: no connection is made (a new one would only get a 403) until access is known to be back. */
  paused = false

  constructor(private readonly deps: ClaudeSubscriptionEventsDeps) {}

  /** Stay connected until `close`; calling it again while connected or waiting does nothing. */
  keepOpen(): void {
    this.wanted = true
    if (!this.paused && !this.running && !this.retry) {
      void this.run()
    }
  }

  /** Access is back (a lease was taken, or the service says allowed): connect again at once. */
  resume(): void {
    if (this.paused) {
      this.paused = false
      this.waitMs = FIRST_WAIT_MS
    }
    this.keepOpen()
  }

  close(): void {
    this.paused = false
    this.wanted = false
    if (this.retry) {
      clearTimeout(this.retry)
      this.retry = null
    }
    this.controller?.abort()
  }

  private later(base: number): void {
    if (!this.wanted || this.retry) {
      return
    }
    // A random wait between half and the whole of the time, so many servers do not come back together.
    const wait = Math.round(base * (0.5 + (this.deps.random ?? Math.random)() * 0.5))
    this.retry = setTimeout(() => {
      this.retry = null
      void this.run()
    }, wait)
    this.retry.unref?.()
  }

  private async run(): Promise<void> {
    if (this.running || !this.wanted) {
      return
    }
    this.running = true
    let next = this.waitMs
    try {
      const credential = await this.deps.credential()
      const pass = credential?.serviceUrl ? await this.deps.passes.get(credential) : null
      if (!credential?.serviceUrl || !pass) {
        this.waitMs = Math.min(this.waitMs * 2, LAST_WAIT_MS)
        return
      }
      const began = Date.now()
      const reason = await this.listen(credential.serviceUrl, pass, credential)
      if (Date.now() - began >= GOOD_CONNECTION_MS) {
        this.waitMs = FIRST_WAIT_MS
      }
      if (reason === 'not_allowed') {
        // Do not reconnect until the person is allowed again: a reconnect would only be refused (and counted as a refusal).
        this.paused = true
        this.deps.onNotAllowed?.()
        return
      }
      if (reason === 'signed_out') {
        // The service ended it because the sign-in ended there: a new pass first.
        this.deps.passes.forget(credential.id)
      }
      next = reason === 'dropped' ? this.waitMs : AFTER_END_MS
      if (reason === 'dropped') {
        this.waitMs = Math.min(this.waitMs * 2, LAST_WAIT_MS)
      }
      if (this.retryAfterMs > 0) {
        next = Math.max(next, this.retryAfterMs)
        this.retryAfterMs = 0
      }
    } catch {
      this.waitMs = Math.min(this.waitMs * 2, LAST_WAIT_MS)
    } finally {
      this.running = false
      if (!this.paused) {
        this.later(next)
      }
    }
  }

  /** Reads one connection to its end. Returns why it ended: an `end` event's reason, or `dropped`. */
  private async listen(
    serviceUrl: string,
    pass: string,
    credential: ClaudeSubscriptionCredential
  ): Promise<string> {
    const controller = new AbortController()
    this.controller = controller
    const silence = this.deps.silenceMs ?? CLAUDE_SUBSCRIPTION_EVENTS_SILENCE_MS
    let watchdog: ReturnType<typeof setTimeout> | null = null
    const arm = (): void => {
      if (watchdog) {
        clearTimeout(watchdog)
      }
      watchdog = setTimeout(() => controller.abort(), silence)
      watchdog.unref?.()
    }
    try {
      arm()
      const computer = this.deps.computer?.()
      const query = computer ? `?computer=${encodeURIComponent(computer)}` : ''
      const response = await this.deps.fetch(
        `${serviceUrl}${CLAUDE_SUBSCRIPTION_POOL_PATH}/events${query}`,
        {
          headers: { authorization: `Bearer ${pass}`, accept: 'text/event-stream' },
          redirect: 'error',
          signal: controller.signal
        }
      )
      if (response.status === 401) {
        // One new pass; if that is refused too the calls to the service mark it not allowed. No loop here.
        this.deps.passes.forget(credential.id)
        return 'dropped'
      }
      if (response.status === 403) {
        return 'not_allowed'
      }
      if (response.status === 429) {
        // TOO_MANY or TOO_MANY_STREAMS: come back when told to (at least the growing wait), never in a tight loop.
        this.retryAfterMs = retryAfterOf(response.headers.get('retry-after'))
        return 'dropped'
      }
      if (!response.ok || !response.body) {
        return 'dropped'
      }
      this.opened += 1
      const parser = new ClaudeSubscriptionEventParser()
      const decoder = new TextDecoder()
      let ended: string | null = null
      for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
        arm()
        for (const { name, data } of parser.push(decoder.decode(chunk, { stream: true }))) {
          if (name === 'hello') {
            continue
          }
          const event = readClaudeSubscriptionEvent(name, data)
          if (event?.type === 'end') {
            ended = event.reason
          } else if (event) {
            this.deps.onEvent(event)
          }
        }
      }
      return ended ?? 'dropped'
    } catch {
      return 'dropped'
    } finally {
      if (watchdog) {
        clearTimeout(watchdog)
      }
      if (this.controller === controller) {
        this.controller = null
      }
    }
  }
}
