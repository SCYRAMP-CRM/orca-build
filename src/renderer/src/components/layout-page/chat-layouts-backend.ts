import type { ChatLayoutsBackend } from './chat-layouts-store'
import {
  CHAT_LAYOUT_MAX_SAVED,
  normalizeChatLayoutName,
  normalizeChatLayoutSnapshot,
  type SavedChatLayout
} from './chat-layouts-validate'

type LayoutsStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

class LayoutsError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export function browserLayoutsStorage(): LayoutsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** Tolerant: an unreadable entry is dropped, the rest stays. */
function parseList(raw: string | null): SavedChatLayout[] {
  if (!raw) {
    return []
  }
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  const items: unknown[] = isRecord(data) && Array.isArray(data.layouts) ? data.layouts : []
  const result: SavedChatLayout[] = []
  const seen = new Set<string>()
  for (const item of items) {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || seen.has(item.id)) {
      continue
    }
    const name = normalizeChatLayoutName(item.name)
    const snapshot = normalizeChatLayoutSnapshot(item.snapshot)
    if (!name || !snapshot) {
      continue
    }
    seen.add(item.id)
    result.push({
      id: item.id,
      name,
      snapshot,
      rev: typeof item.rev === 'number' ? item.rev : 1,
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : 0,
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0
    })
  }
  return result
}

/**
 * The saved layouts of this browser: one list under one key, read and written whole in one step (storage is synchronous, so two
 * tabs of the same browser never interleave). A full or blocked storage is an error the window says in words.
 */
export function createLocalLayoutsBackend(
  storage: LayoutsStorage | null,
  keyOf: () => string | null
): ChatLayoutsBackend {
  const need = (): { store: LayoutsStorage; key: string } => {
    const key = keyOf()
    if (!key) {
      throw new LayoutsError('identity', 'Who is signed in here is not known yet.')
    }
    if (!storage) {
      throw new LayoutsError('storage', 'This browser cannot keep layouts.')
    }
    return { store: storage, key }
  }
  const read = (): { list: SavedChatLayout[]; write: (next: SavedChatLayout[]) => void } => {
    const { store, key } = need()
    let raw: string | null
    try {
      raw = store.getItem(key)
    } catch {
      throw new LayoutsError('storage', 'This browser cannot read its layouts.')
    }
    return {
      list: parseList(raw),
      write: (next) => {
        try {
          store.setItem(key, JSON.stringify({ v: 1, layouts: next }))
        } catch {
          throw new LayoutsError('storage', 'This browser cannot keep layouts (full or blocked).')
        }
      }
    }
  }
  return {
    list: async () =>
      read().list.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)),
    create: async (input) => {
      const name = normalizeChatLayoutName(input.name)
      const snapshot = normalizeChatLayoutSnapshot(input.snapshot)
      if (!input.id || !name || !snapshot) {
        throw new LayoutsError('invalid_argument', 'Invalid layout name or contents.')
      }
      const { list, write } = read()
      const existing = list.find((layout) => layout.id === input.id)
      if (existing) {
        // A repeated create (same id, same content) answers with what is there.
        if (
          existing.name === name &&
          JSON.stringify(existing.snapshot) === JSON.stringify(snapshot)
        ) {
          return existing
        }
        throw new LayoutsError('request_key_conflict', 'This layout id is already used.')
      }
      if (list.length >= CHAT_LAYOUT_MAX_SAVED) {
        throw new LayoutsError('invalid_argument', 'Too many saved layouts.')
      }
      const now = Date.now()
      const saved: SavedChatLayout = {
        id: input.id,
        name,
        snapshot,
        rev: 1,
        createdAt: now,
        updatedAt: now
      }
      write([...list, saved])
      return saved
    },
    update: async (input) => {
      const name = input.name === undefined ? undefined : normalizeChatLayoutName(input.name)
      const snapshot =
        input.snapshot === undefined ? undefined : normalizeChatLayoutSnapshot(input.snapshot)
      if (name === null || snapshot === null || (name === undefined && snapshot === undefined)) {
        throw new LayoutsError('invalid_argument', 'Invalid layout name or contents.')
      }
      const { list, write } = read()
      const existing = list.find((layout) => layout.id === input.id)
      if (!existing) {
        throw new LayoutsError('not_found', 'Layout not found.')
      }
      if (input.expectedRev !== undefined && input.expectedRev !== existing.rev) {
        throw new LayoutsError('request_key_conflict', 'This layout was changed in another tab.')
      }
      const saved: SavedChatLayout = {
        ...existing,
        name: name ?? existing.name,
        snapshot: snapshot ?? existing.snapshot,
        rev: existing.rev + 1,
        updatedAt: Date.now()
      }
      write(list.map((layout) => (layout.id === saved.id ? saved : layout)))
      return saved
    },
    remove: async (id) => {
      const { list, write } = read()
      // Deleting a layout that is already gone is fine: the list is what the owner wanted.
      if (list.some((layout) => layout.id === id)) {
        write(list.filter((layout) => layout.id !== id))
      }
    }
  }
}
