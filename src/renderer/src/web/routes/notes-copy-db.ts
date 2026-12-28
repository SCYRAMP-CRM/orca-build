import type {
  CopyDb,
  CopyMeta,
  CopyNote,
  CopyPointer,
  CopySlice,
  CopyWrite,
  OutboxOp
} from './notes-copy-types'

const DB_NAME = 'orca-notes-copy'
const POINTER_KEY = 'current'
const OPEN_TIMEOUT_MS = 4000

const clone = <T>(value: T): T => structuredClone(value)
const noteKey = (scope: string, id: string): string => `${encodeURIComponent(scope)}|${id}`
const opKey = (scope: string, seq: number): string =>
  `${encodeURIComponent(scope)}|${String(seq).padStart(18, '0')}`
const prefixRange = (scope: string): IDBKeyRange => {
  const prefix = `${encodeURIComponent(scope)}|`
  return IDBKeyRange.bound(prefix, `${prefix}\uffff`)
}

/** An in-memory copy: the stand-in when storage is refused, and the fake of the tests. Nothing survives a reload. */
export function createMemoryCopyDb(): CopyDb {
  let pointer: CopyPointer | null = null
  const scopes = new Map<string, CopySlice>()
  const sliceOf = (scope: string): CopySlice => {
    let slice = scopes.get(scope)
    if (!slice) {
      slice = { meta: null, notes: new Map(), outbox: [] }
      scopes.set(scope, slice)
    }
    return slice
  }
  return {
    persistent: false,
    readPointer: async () => (pointer ? clone(pointer) : null),
    writePointer: async (next) => {
      pointer = next ? clone(next) : null
    },
    readAll: async (scope) => clone(sliceOf(scope)),
    async mutate(scope, want, fn) {
      const slice = sliceOf(scope)
      const view: CopySlice = {
        meta: slice.meta ? clone(slice.meta) : null,
        notes: new Map(
          want.notes === 'all'
            ? [...slice.notes].map(([id, note]) => [id, clone(note)])
            : want.notes.flatMap((id) => {
                const note = slice.notes.get(id)
                return note ? [[id, clone(note)] as const] : []
              })
        ),
        outbox: clone(slice.outbox)
      }
      const { out, write } = fn(view)
      applyMemory(slice, write)
      return out
    },
    async removeScope(scope) {
      scopes.delete(scope)
    },
    async removeEverything() {
      scopes.clear()
      pointer = null
    },
    close() {}
  }
}

function applyMemory(slice: CopySlice, write: CopyWrite | undefined): void {
  if (!write) {
    return
  }
  if (write.meta) {
    slice.meta = clone(write.meta)
  }
  for (const id of write.deleteNotes ?? []) {
    slice.notes.delete(id)
  }
  for (const note of write.putNotes ?? []) {
    slice.notes.set(note.id, clone(note))
  }
  const gone = new Set(write.deleteOps ?? [])
  const put = new Map((write.putOps ?? []).map((op) => [op.seq, clone(op)]))
  slice.outbox = [
    ...slice.outbox.filter((op) => !gone.has(op.seq) && !put.has(op.seq)),
    ...put.values()
  ]
    .filter((op) => !gone.has(op.seq))
    .sort((a, b) => a.seq - b.seq)
}

const wait = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

type Keyed<T> = { key: string; value: T }

/** The copy in IndexedDB: one record per note, one per waiting change, one meta record per copy. */
export function createIdbCopyDb(db: IDBDatabase): CopyDb {
  async function readSlice(
    tx: IDBTransaction,
    scope: string,
    notes: readonly string[] | 'all'
  ): Promise<CopySlice> {
    const metaRow = (await wait(tx.objectStore('meta').get(scope))) as Keyed<CopyMeta> | undefined
    const opRows = (await wait(
      tx.objectStore('outbox').getAll(prefixRange(scope))
    )) as Keyed<OutboxOp>[]
    const noteStore = tx.objectStore('notes')
    const rows =
      notes === 'all'
        ? ((await wait(noteStore.getAll(prefixRange(scope)))) as Keyed<CopyNote>[])
        : (await Promise.all(notes.map((id) => wait(noteStore.get(noteKey(scope, id)))))).filter(
            (row): row is Keyed<CopyNote> => !!row
          )
    return {
      meta: metaRow?.value ?? null,
      notes: new Map(rows.map((row) => [row.value.id, row.value])),
      outbox: opRows.map((row) => row.value).sort((a, b) => a.seq - b.seq)
    }
  }

  function writeSlice(tx: IDBTransaction, scope: string, write: CopyWrite | undefined): void {
    if (!write) {
      return
    }
    if (write.meta) {
      tx.objectStore('meta').put({ key: scope, value: write.meta })
    }
    const notes = tx.objectStore('notes')
    for (const id of write.deleteNotes ?? []) {
      notes.delete(noteKey(scope, id))
    }
    for (const note of write.putNotes ?? []) {
      notes.put({ key: noteKey(scope, note.id), value: note })
    }
    const outbox = tx.objectStore('outbox')
    for (const seq of write.deleteOps ?? []) {
      outbox.delete(opKey(scope, seq))
    }
    for (const op of write.putOps ?? []) {
      outbox.put({ key: opKey(scope, op.seq), value: op })
    }
  }

  const stores = ['pointer', 'meta', 'notes', 'outbox']
  return {
    persistent: true,
    async readPointer() {
      const tx = db.transaction('pointer', 'readonly')
      const row = (await wait(tx.objectStore('pointer').get(POINTER_KEY))) as
        | Keyed<CopyPointer>
        | undefined
      return row?.value ?? null
    },
    async writePointer(pointer) {
      const tx = db.transaction('pointer', 'readwrite')
      if (pointer) {
        tx.objectStore('pointer').put({ key: POINTER_KEY, value: pointer })
      } else {
        tx.objectStore('pointer').delete(POINTER_KEY)
      }
      await done(tx)
    },
    async readAll(scope) {
      const tx = db.transaction(stores, 'readonly')
      return readSlice(tx, scope, 'all')
    },
    async mutate(scope, want, fn) {
      const tx = db.transaction(stores, 'readwrite')
      const finished = done(tx)
      finished.catch(() => {})
      const slice = await readSlice(tx, scope, want.notes)
      const { out, write } = fn(slice)
      writeSlice(tx, scope, write)
      await finished
      return out
    },
    async removeScope(scope) {
      const tx = db.transaction(stores, 'readwrite')
      tx.objectStore('meta').delete(scope)
      tx.objectStore('notes').delete(prefixRange(scope))
      tx.objectStore('outbox').delete(prefixRange(scope))
      await done(tx)
    },
    async removeEverything() {
      const tx = db.transaction(stores, 'readwrite')
      for (const name of stores) {
        tx.objectStore(name).clear()
      }
      await done(tx)
    },
    close() {
      db.close()
    }
  }
}

/** Opens the IndexedDB copy, or null when the browser refuses (private mode, blocked site data, no support). */
export async function openIdbCopyDb(factory?: IDBFactory | null): Promise<CopyDb | null> {
  try {
    const idb =
      factory === undefined ? (globalThis as { indexedDB?: IDBFactory }).indexedDB : factory
    if (!idb) {
      return null
    }
    const request = idb.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('pointer', { keyPath: 'key' })
      db.createObjectStore('meta', { keyPath: 'key' })
      db.createObjectStore('notes', { keyPath: 'key' })
      db.createObjectStore('outbox', { keyPath: 'key' })
    }
    const db = await Promise.race([
      wait(request),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('IndexedDB did not open')), OPEN_TIMEOUT_MS)
      )
    ])
    db.onversionchange = () => db.close()
    return createIdbCopyDb(db)
  } catch {
    return null
  }
}
