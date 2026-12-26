import { createHash } from 'node:crypto'
import type { CrmIdentity } from './local-entry-crm'

const sha = (text: string): string => createHash('sha256').update(text).digest('hex')

/** What the sidebar's account button shows: a name and initials, never a credential. */
export function profileOf(
  identity: CrmIdentity,
  handleHash: string
): { displayName: string; initials: string; epoch: string; storageScope: string } {
  const words = identity.displayName.split(/[\s@._-]+/).filter(Boolean)
  const initials = (
    words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  ).toUpperCase()
  return {
    displayName: identity.displayName.slice(0, 128),
    initials,
    epoch: sha(`epoch:${handleHash}`).slice(0, 32),
    // The same account storage namespace the Dev connector derives from the CRM user and organisation.
    storageScope: sha(JSON.stringify(['orca-browser-v1', identity.userId, identity.organizationId]))
  }
}
