// A start in the wrong order (the host's secret store not ready when the file is read) must not lose a sign-in for good.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SessionStore, type Sealer } from './local-entry-store'

const IDENTITY = { userId: 'u-1', organizationId: 'o-1', displayName: 'Test Owner' }

describe('sign-in credentials the host could not open at the start', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'local-entry-store-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const working: Sealer = {
    seal: (text) => Buffer.from(text).toString('base64'),
    unseal: (sealed) => Buffer.from(sealed, 'base64').toString()
  }

  it('keeps the sealed copy, opens it later, and does not write the file without it', async () => {
    const first = new SessionStore(dir, working)
    const handle = await first.create(IDENTITY, 'crm_token=secret-value', Date.UTC(2100, 0, 1))
    let ready = false
    const late: Sealer = {
      seal: (text) => (ready ? working.seal(text) : null),
      unseal: (sealed) => (ready ? working.unseal(sealed) : null)
    }
    const second = new SessionStore(dir, late)
    await second.ready
    expect(second.all()[0].cookie).toBeNull()
    // Something else changes the file while the credential is still shut.
    await second.update(second.all()[0].hash, { okAt: Date.UTC(2025, 0, 1) })
    expect(readFileSync(join(dir, 'local-entry', 'sessions.json'), 'utf8')).toContain(
      'sealedCookie'
    )
    ready = true
    expect(second.all()[0].cookie).toBe('crm_token=secret-value')
    expect(second.get(handle)?.session.userId).toBe('u-1')
    // And a later start with a working host sees it.
    const third = new SessionStore(dir, working)
    await third.ready
    expect(third.all()[0].cookie).toBe('crm_token=secret-value')
  })

  it('forgets the sealed copy when the sign-in is removed', async () => {
    const first = new SessionStore(dir, working)
    await first.create(IDENTITY, 'crm_token=secret-value', Date.UTC(2100, 0, 1))
    const second = new SessionStore(dir, { seal: () => null, unseal: () => null })
    await second.ready
    await second.remove(second.all()[0].hash)
    expect(readFileSync(join(dir, 'local-entry', 'sessions.json'), 'utf8')).not.toContain(
      'sealedCookie'
    )
  })
})
