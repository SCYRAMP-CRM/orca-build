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

  it('keeps the sealed copy, opens it later, and does not write the file without it', () => {
    const first = new SessionStore(dir, working)
    const handle = first.create(IDENTITY, 'crm_token=secret-value', Date.now() + 60_000)
    let ready = false
    const late: Sealer = {
      seal: (text) => (ready ? working.seal(text) : null),
      unseal: (sealed) => (ready ? working.unseal(sealed) : null)
    }
    const second = new SessionStore(dir, late)
    expect(second.all()[0].cookie).toBeNull()
    // Something else changes the file while the credential is still shut.
    second.update(second.all()[0].hash, { okAt: Date.now() })
    expect(readFileSync(join(dir, 'local-entry', 'sessions.json'), 'utf8')).toContain(
      'sealedCookie'
    )
    ready = true
    expect(second.all()[0].cookie).toBe('crm_token=secret-value')
    expect(second.get(handle)?.session.userId).toBe('u-1')
    // And a later start with a working host sees it.
    expect(new SessionStore(dir, working).all()[0].cookie).toBe('crm_token=secret-value')
  })

  it('forgets the sealed copy when the sign-in is removed', () => {
    const first = new SessionStore(dir, working)
    first.create(IDENTITY, 'crm_token=secret-value', Date.now() + 60_000)
    const second = new SessionStore(dir, { seal: () => null, unseal: () => null })
    second.remove(second.all()[0].hash)
    expect(readFileSync(join(dir, 'local-entry', 'sessions.json'), 'utf8')).not.toContain(
      'sealedCookie'
    )
  })
})
