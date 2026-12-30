import { mkdirSync as mk, writeFileSync as wf } from 'node:fs'
import { join } from 'node:path'
export const writeOwner = (profile: string, text: string | null): void => {
  mk(join(profile, 'local-entry'), { recursive: true })
  if (text !== null) {
    wf(join(profile, 'local-entry', 'owner.json'), text)
  }
}
export const oldFormat = (a: { id: string; org: string; name: string }): string =>
  JSON.stringify({
    version: 1,
    userId: a.id,
    organizationId: a.org,
    displayName: a.name,
    confirmedAt: 1750000000000
  })
