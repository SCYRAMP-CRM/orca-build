// The person's choice of subscription (Settings > Subscription), saved in the CRM with the CRM sign-in Orca already holds in
// memory: the CRM's own route for a person's `preferred`, which only its administrator may use. Only ever the signed-in person's
// own id and only `preferred`: never `allowed`, never someone else. Answers are codes; no body, cookie or token is kept or shown.

import type { ClaudeSubscriptionCredential } from './claude-subscription-broker-client'

const TIMEOUT_MS = 4_000
const CSRF_TOKEN = /^[a-f0-9]{64}$/
const PATH = '/v1/org/claude-pool'

export type ClaudeSubscriptionPreferredSave = 'saved' | 'not-administrator' | 'failed'

export type ClaudeSubscriptionPreferredClient = {
  /** Whether the CRM says this sign-in is its administrator; null when it could not say. */
  administrator: (credential: ClaudeSubscriptionCredential) => Promise<boolean | null>
  /** Saves `subscriptionId` (null: Automatic) as the choice of the person this sign-in belongs to. */
  save: (
    credential: ClaudeSubscriptionCredential,
    subscriptionId: string | null
  ) => Promise<ClaudeSubscriptionPreferredSave>
}

async function code(response: Response): Promise<string | null> {
  const body: unknown = await response.json().catch(() => null)
  const value = (body as { code?: unknown } | null)?.code
  return typeof value === 'string' ? value : null
}

export function claudeSubscriptionPreferredClient(deps: {
  fetch: typeof fetch
}): ClaudeSubscriptionPreferredClient {
  const ask = (url: string, init: RequestInit): Promise<Response | null> =>
    deps
      .fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
      .catch(() => null)
  return {
    async administrator(credential) {
      const response = await ask(`${credential.crmUrl}${PATH}/me`, {
        headers: { accept: 'application/json', cookie: credential.cookie }
      })
      if (!response?.ok) {
        return null
      }
      const body: unknown = await response.json().catch(() => null)
      const admin = (body as { admin?: unknown } | null)?.admin
      return typeof admin === 'boolean' ? admin : null
    },

    async save(credential, subscriptionId) {
      // The id is the sign-in's own; without it nothing is sent.
      if (!credential.userId) {
        return 'failed'
      }
      const asked = await ask(`${credential.crmUrl}/v1/auth/csrf-token`, {
        headers: { accept: 'application/json', cookie: credential.cookie }
      })
      const csrf = asked?.ok
        ? ((await asked.json().catch(() => null)) as { csrfToken?: unknown } | null)?.csrfToken
        : null
      if (typeof csrf !== 'string' || !CSRF_TOKEN.test(csrf)) {
        return 'failed'
      }
      const response = await ask(
        `${credential.crmUrl}${PATH}/admin/people/${encodeURIComponent(credential.userId)}`,
        {
          method: 'PUT',
          headers: {
            accept: 'application/json',
            'content-type': 'application/json',
            cookie: `${credential.cookie}; crm_csrf=${csrf}`,
            'x-csrf-token': csrf
          },
          body: JSON.stringify({ preferred: subscriptionId })
        }
      )
      if (!response) {
        return 'failed'
      }
      if (response.ok) {
        return 'saved'
      }
      return response.status === 403 && (await code(response)) === 'NOT_ADMIN'
        ? 'not-administrator'
        : 'failed'
    }
  }
}
