import { vi } from 'vitest'
import { NotesError, type CrmNote, type NotesClient } from './web-notes-client'
import { createMemoryCopyDb } from './notes-copy-db'
import { NotesEngine } from './notes-engine'
import type { NotesLock } from './notes-tabs'

// Test helpers: a CRM stand-in with paging that counts calls and can be down, and devices with separate storage.

export const note = (
  id: string,
  title: string,
  content = '',
  updatedAt = '2026-12-18T10:30:00Z'
): CrmNote => ({ id, title, content, createdAt: '2026-12-18T10:00:00Z', updatedAt })

export type Fake = NotesClient & { [K in keyof NotesClient]: ReturnType<typeof vi.fn> }

export function crm(initial: CrmNote[] = [note('a', 'Alpha', 'first'), note('b', 'Beta')]) {
  const state = {
    notes: [...initial],
    readsDown: false,
    writesDown: false,
    calls: [] as string[],
    clock: 0,
    pageSize: 100
  }
  const stamp = (): string => `2026-12-19T00:00:${String(++state.clock).padStart(2, '0')}Z`
  const guard = (write: boolean): void => {
    if (state.readsDown || (write && state.writesDown)) {
      throw new TypeError('Failed to fetch')
    }
  }
  const client = {
    load: vi.fn(async (options?: { pages?: number; fromPage?: number }) => {
      guard(false)
      state.calls.push('load')
      const pages = Math.max(1, options?.pages ?? 1)
      const from = Math.max(1, options?.fromPage ?? 1)
      return {
        userId: 'u1',
        total: state.notes.length,
        notes: state.notes
          .slice((from - 1) * state.pageSize, (from - 1 + pages) * state.pageSize)
          .map((n) => ({ ...n }))
      }
    }),
    create: vi.fn(async (_u: string, title: string, content = '') => {
      guard(true)
      state.calls.push(`create:${title}`)
      const row = {
        ...note(`id${state.notes.length + 1}`, title, content.trim(), stamp()),
        createdAt: stamp()
      }
      state.notes.unshift(row)
      return { ...row }
    }),
    update: vi.fn(async (id: string, fields: { title: string; content: string }) => {
      guard(true)
      state.calls.push(`update:${id}:${fields.content}`)
      const row = state.notes.find((n) => n.id === id)
      if (!row) {
        throw new NotesError('unavailable', 'gone', 404)
      }
      Object.assign(row, {
        title: fields.title,
        content: fields.content.trim(),
        updatedAt: stamp()
      })
      return { updatedAt: row.updatedAt }
    }),
    remove: vi.fn(async (id: string) => {
      guard(true)
      state.calls.push(`remove:${id}`)
      state.notes = state.notes.filter((n) => n.id !== id)
    }),
    reorder: vi.fn(async (ids: string[]) => {
      guard(true)
      state.calls.push(`reorder:${ids.length}`)
    }),
    signIn: vi.fn(async () => 'ok' as const),
    signOut: vi.fn(async () => {})
  } as unknown as Fake
  return { state, client }
}

/** A lock of its own, so two devices in one test never wait for each other. */
export function ownLock(): NotesLock {
  const chains = new Map<string, Promise<unknown>>()
  return (name, run) => {
    const next = (chains.get(name) ?? Promise.resolve()).then(run, run)
    chains.set(
      name,
      next.catch(() => {})
    )
    return next
  }
}

/** A device: its own storage, lock and clock offset; no channel to any other tab. */
export function device(client: Fake, clock: { now: number }): NotesEngine {
  return new NotesEngine(client, {
    openDb: async () => createMemoryCopyDb(),
    now: () => clock.now,
    hint: () => '',
    address: () => 'x',
    sendDelayMs: 60_000,
    retryDelaysMs: [60_000],
    persistDelayMs: 1,
    typingMs: 0,
    lock: ownLock(),
    channel: () => ({ post() {}, listen: () => () => {}, close() {} })
  })
}

export const tick = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export const ready = (e: NotesEngine) => {
  const view = e.getView()
  if (view.kind !== 'ready') {
    throw new Error(`not ready: ${view.kind}`)
  }
  return view
}
