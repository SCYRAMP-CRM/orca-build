// Fault 7: on a file system without hard links the owner record is written through a create-only open. A write that fails
// must not leave a half-written record behind.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ noLinks: false, failWrite: false }))
vi.mock('node:fs', async (importOriginal) => {
  const real = await importOriginal<typeof import('node:fs')>()
  return {
    ...real,
    linkSync: (...args: Parameters<typeof real.linkSync>) => {
      if (state.noLinks) {
        throw Object.assign(new Error('no hard links here'), { code: 'EPERM' })
      }
      return real.linkSync(...args)
    },
    writeFileSync: (...args: Parameters<typeof real.writeFileSync>) => {
      if (state.failWrite && typeof args[0] === 'number') {
        throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
      }
      return real.writeFileSync(...args)
    }
  }
})

import { OwnerStore } from './local-entry-store'

describe('owner record without hard links', () => {
  let dir: string
  const id = { userId: 'u-1', organizationId: 'o-1', displayName: 'Test' }
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'owner-fallback-'))
    state.noLinks = true
    state.failWrite = false
  })
  afterEach(() => {
    state.noLinks = false
    state.failWrite = false
    rmSync(dir, { recursive: true, force: true })
  })

  it('still claims create-only, whole, and a second claimant loses', () => {
    const store = new OwnerStore(dir)
    const first = store.claimRecord(id, 1)
    expect(first.result).toBe('claimed')
    expect(store.state().kind).toBe('owner')
    expect(store.claimRecord({ ...id, userId: 'u-2' }, 2).result).toBe('exists')
    expect(store.owner()?.userId).toBe('u-1')
  })

  it('a failed write removes the file it created: no damaged record, the next claimant can claim', () => {
    const store = new OwnerStore(dir)
    state.failWrite = true
    expect(() => store.claimRecord(id, 1)).toThrow(/disk full/)
    expect(existsSync(join(dir, 'local-entry', 'owner.json'))).toBe(false)
    expect(store.state().kind).toBe('none')
    state.failWrite = false
    expect(store.claimRecord(id, 2).result).toBe('claimed')
    expect(JSON.parse(readFileSync(join(dir, 'local-entry', 'owner.json'), 'utf8')).userId).toBe(
      'u-1'
    )
  })
})
