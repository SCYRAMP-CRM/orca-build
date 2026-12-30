// The gift lane of the Accounts page asks the CRM whether a login is a person of the owner's own organisation. It makes no
// sign-in, no session and no device here and keeps nothing: the CRM's own credential is dropped as soon as the answer is known.
import type { CrmClient } from './local-entry-crm'
import type { LocalEntryConfig } from './local-entry-http'

export type OrgMember = { userId: string; displayName: string; isOwner: boolean }

export async function verifyOrgMember(
  deps: {
    config: () => Promise<LocalEntryConfig | null>
    owner: () => Promise<{ userId: string; organizationId: string } | null>
    crm: (url: string) => CrmClient
  },
  username: string,
  password: string
): Promise<OrgMember | 'rate-limited' | null> {
  const cfg = await deps.config()
  const owner = await deps.owner()
  if (!cfg || !owner) {
    return null
  }
  const result = await deps.crm(cfg.crmUrl).login(username, password)
  if (result.status === 'rate-limited') {
    return 'rate-limited'
  }
  // One answer for "the CRM refuses" and "another organisation", so the reply does not tell which.
  if (result.status !== 'ok' || result.identity.organizationId !== owner.organizationId) {
    return null
  }
  return {
    userId: result.identity.userId,
    displayName: result.identity.displayName,
    isOwner: owner.userId === result.identity.userId
  }
}
