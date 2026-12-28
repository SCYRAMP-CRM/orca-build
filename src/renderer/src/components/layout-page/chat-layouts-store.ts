import { create } from 'zustand'
import type { SavedChatLayout } from './chat-layouts-validate'
import type { LayoutSnapshot } from './layout-model'
import { parseSnapshot } from './layout-model'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'

/** A saved layout as the window uses it: the snapshot already parsed by the layout model. */
export type SavedLayout = Omit<SavedChatLayout, 'snapshot'> & { snapshot: LayoutSnapshot }

/** Why a change was not saved: the window says so in words; nothing is ever silently dropped. */
/** `storage`: this browser cannot keep it (full or blocked); `wait`: who is signed in is not known yet. */
export type SaveFailure = 'storage' | 'wait' | 'conflict' | 'refused'
export type SaveResult<T = void> = { ok: true; value: T } | { ok: false; failure: SaveFailure }

/** Where the saved layouts are kept (this browser, under the signed-in person). Nothing here leaves the device. */
export type ChatLayoutsBackend = {
  list: () => Promise<SavedChatLayout[]>
  create: (input: {
    id: string
    name: string
    snapshot: LayoutSnapshot
  }) => Promise<SavedChatLayout>
  update: (input: {
    id: string
    name?: string
    snapshot?: LayoutSnapshot
    expectedRev?: number
  }) => Promise<SavedChatLayout>
  remove: (id: string) => Promise<void>
}

export const ACTIVE_LAYOUT_KEY = 'orca:layout-active:v1'
type Storage2 = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function browserStorage(): Storage2 | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function toSaved(layout: SavedChatLayout): SavedLayout {
  return { ...layout, snapshot: parseSnapshot(layout.snapshot) }
}

export function classifyFailure(error: unknown): SaveFailure {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
  if (code === 'request_key_conflict') {
    return 'conflict'
  }
  if (code === 'invalid_argument' || code === 'not_found') {
    return 'refused'
  }
  return code === 'identity' ? 'wait' : 'storage'
}

export type ChatLayoutsStore = {
  layouts: SavedLayout[]
  /** `ready` once the list has been read from this browser; `failed` when it could not be read. */
  status: 'idle' | 'loading' | 'ready' | 'failed'
  /** The layout in use on THIS device (kept in this browser; each device shows its own screens). */
  activeId: string | null
  load: () => Promise<void>
  setActive: (id: string | null) => void
  create: (name: string, snapshot: LayoutSnapshot) => Promise<SaveResult<SavedLayout>>
  /** Saves the snapshot over a layout; `value` is the layout as it was, for the Undo. */
  override: (id: string, snapshot: LayoutSnapshot) => Promise<SaveResult<SavedLayout>>
  /** Puts the contents of an earlier version back (Undo), refused if another tab saved since. */
  restore: (previous: SavedLayout, afterRev: number) => Promise<SaveResult<SavedLayout>>
  rename: (id: string, name: string) => Promise<SaveResult<SavedLayout>>
  remove: (id: string) => Promise<SaveResult>
}

function newId(): string {
  return createNonSecureContextUuid()
}

export function createChatLayoutsStore(
  remote: ChatLayoutsBackend,
  storage: Storage2 | null = browserStorage(),
  /** The storage key of the mark; it names the signed-in person, which may not be known yet (then there is no mark). */
  activeKey: () => string | null = () => ACTIVE_LAYOUT_KEY
) {
  const readActive = (): string | null => {
    try {
      const key = activeKey()
      return key ? (storage?.getItem(key) ?? null) : null
    } catch {
      return null
    }
  }
  return create<ChatLayoutsStore>((set, get) => {
    const put = (layout: SavedLayout): void =>
      set((state) => ({
        layouts: state.layouts.some((l) => l.id === layout.id)
          ? state.layouts.map((l) => (l.id === layout.id ? layout : l))
          : [...state.layouts, layout]
      }))
    // A refused or stale write: show what is stored now, so the next press works on the truth.
    const failed = async (error: unknown): Promise<{ ok: false; failure: SaveFailure }> => {
      const failure = classifyFailure(error)
      if (failure === 'conflict') {
        await get().load()
      }
      return { ok: false, failure }
    }
    return {
      layouts: [],
      status: 'idle',
      activeId: readActive(),
      load: async () => {
        set((state) => ({ status: state.status === 'ready' ? 'ready' : 'loading' }))
        try {
          const list = (await remote.list()).map(toSaved)
          set({ layouts: list, status: 'ready', activeId: readActive() })
        } catch {
          set((state) => ({
            status: state.layouts.length || state.status === 'ready' ? 'ready' : 'failed'
          }))
          // The list shown stays what it was; opening the window again reads again.
        }
      },
      setActive: (id) => {
        set({ activeId: id })
        try {
          const key = activeKey()
          if (key && id) {
            storage?.setItem(key, id)
          } else if (key) {
            storage?.removeItem(key)
          }
        } catch {
          // Only the mark of the layout in use is lost on reload.
        }
      },
      create: async (name, snapshot) => {
        try {
          const saved = toSaved(await remote.create({ id: newId(), name, snapshot }))
          put(saved)
          get().setActive(saved.id)
          return { ok: true, value: saved }
        } catch (error) {
          return failed(error)
        }
      },
      override: async (id, snapshot) => {
        const before = get().layouts.find((l) => l.id === id)
        if (!before) {
          return { ok: false, failure: 'refused' }
        }
        try {
          const saved = toSaved(await remote.update({ id, snapshot, expectedRev: before.rev }))
          put(saved)
          get().setActive(id)
          return { ok: true, value: before }
        } catch (error) {
          return failed(error)
        }
      },
      restore: async (previous, afterRev) => {
        try {
          const saved = toSaved(
            await remote.update({
              id: previous.id,
              snapshot: previous.snapshot,
              expectedRev: afterRev
            })
          )
          put(saved)
          return { ok: true, value: saved }
        } catch (error) {
          return failed(error)
        }
      },
      rename: async (id, name) => {
        try {
          const saved = toSaved(await remote.update({ id, name }))
          put(saved)
          return { ok: true, value: saved }
        } catch (error) {
          return failed(error)
        }
      },
      remove: async (id) => {
        try {
          await remote.remove(id)
          set((state) => ({ layouts: state.layouts.filter((l) => l.id !== id) }))
          if (get().activeId === id) {
            get().setActive(null)
          }
          return { ok: true, value: undefined }
        } catch (error) {
          return failed(error)
        }
      }
    }
  })
}
