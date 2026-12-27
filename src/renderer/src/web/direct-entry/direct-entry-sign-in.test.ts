import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signInToLocalEntry } from './direct-entry-sign-in'

const page = { origin: 'http://localhost:16787' } as Location

function answer(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })) as typeof fetch
}

describe('signInToLocalEntry answers', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key)
      }
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('opens on 200 and keeps the page secret', async () => {
    expect(await signInToLocalEntry(page, 'a', 'b', answer(200, { ok: true }))).toEqual({
      ok: true
    })
    expect(store.size).toBe(1)
  })

  it('maps the answers a computer gives and forgets the secret on a refusal', async () => {
    for (const code of [
      'not_owner',
      'owner_unreadable',
      'not_local',
      'not_set_up',
      'invalid_credentials'
    ]) {
      const result = await signInToLocalEntry(page, 'a', 'b', answer(403, { code }))
      expect(result).toEqual({ ok: false, code })
    }
    expect(store.size).toBe(0)
  })

  it('has no "owner not confirmed" answer any more: an old answer reads as a plain failure', async () => {
    expect(
      await signInToLocalEntry(page, 'a', 'b', answer(403, { code: 'owner_not_confirmed' }))
    ).toEqual({ ok: false, code: 'failed' })
  })
})
