import type * as filePromises from 'node:fs/promises'
// Fault 7: on a file system without hard links the owner record is written through a create-only open. A write that fails
// must not leave a half-written record behind.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ noLinks: false, failWrite: false }))
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof filePromises>()
  return {
    ...real,
    link: async (...args: Parameters<typeof real.link>) => {
      if (state.noLinks) {
        throw Object.assign(new Error('no hard links here'), { code: 'EPERM' })
      }
      return real.link(...args)
    },
    writeFile: async (...args: Parameters<typeof real.writeFile>) => {
      if (state.failWrite && typeof args[0] === 'object' && 'fd' in args[0]) {
        throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
      }
      return real.writeFile(...args)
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

  it('still claims create-only, whole, and a second claimant loses', async () => {
    const store = new OwnerStore(dir)
    const first = await store.claimRecord(id, 1)
    expect(first.result).toBe('claimed')
    expect((await store.state()).kind).toBe('owner')
    expect((await store.claimRecord({ ...id, userId: 'u-2' }, 2)).result).toBe('exists')
    expect((await store.owner())?.userId).toBe('u-1')
  })

  it('a failed write removes the file it created: no damaged record, the next claimant can claim', async () => {
    const store = new OwnerStore(dir)
    state.failWrite = true
    await expect(store.claimRecord(id, 1)).rejects.toThrow(/disk full/)
    expect(existsSync(join(dir, 'local-entry', 'owner.json'))).toBe(false)
    expect((await store.state()).kind).toBe('none')
    state.failWrite = false
    expect((await store.claimRecord(id, 2)).result).toBe('claimed')
    expect(JSON.parse(readFileSync(join(dir, 'local-entry', 'owner.json'), 'utf8')).userId).toBe(
      'u-1'
    )
  })
})
