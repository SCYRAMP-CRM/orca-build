import type { Numbers } from '../apply-plan.ts'
import { safeRecord } from '../safe-text.ts'
import type { WorkerState } from '../state.ts'
import type { Engine, Entry } from '../types.ts'

const PAGE = 500

/** Writes records to the engine's copy and to the worker's own small one. */
export async function putPage(
  state: WorkerState,
  engine: Engine,
  type: string,
  entries: Entry[],
  from: 'first' | 'compare' | 'log',
  numbers: Numbers
): Promise<void> {
  for (let i = 0; i < entries.length; i += PAGE) {
    // The one door into both stores: cleaned here whatever the reader did before.
    const page = entries.slice(i, i + PAGE).map((entry) => ({
      ...entry,
      record: safeRecord(entry.record) as Record<string, unknown>
    }))
    const done = await engine.call('entries.put', {
      source: 'crm',
      type,
      rows: page.map((entry) => ({ id: entry.id, changed: entry.changed, json: entry.record })),
      from
    })
    state.putRecords(page)
    numbers.added = (numbers.added ?? 0) + done.added
    numbers.changed = (numbers.changed ?? 0) + done.changed
  }
}

/** Tells the engine every id that still exists; what is not among them is gone at the source. */
export async function putIds(
  state: WorkerState,
  engine: Engine,
  type: string,
  ids: string[],
  numbers: Numbers
): Promise<void> {
  const known = new Set(ids)
  const gone = state.ids(type).filter((id) => !known.has(id))
  if (gone.length > 0) {
    // The engine refuses a list that would take away a large part of a type: a broken answer must not empty the tree.
    await engine.call('entries.ids', { source: 'crm', type, ids })
    state.dropRecords(type, gone)
    numbers.removed = (numbers.removed ?? 0) + gone.length
  }
}

/** A whole set of records at once: what is new or changed is written, what is missing is gone. */
export async function putEntries(
  state: WorkerState,
  engine: Engine,
  entries: Entry[],
  from: 'first' | 'compare',
  numbers: Numbers
): Promise<void> {
  const byType = new Map<string, Entry[]>()
  for (const entry of entries) {
    const list = byType.get(entry.type)
    if (list) {
      list.push(entry)
    } else {
      byType.set(entry.type, [entry])
    }
  }
  for (const [type, list] of byType) {
    await putPage(state, engine, type, list, from, numbers)
    await putIds(
      state,
      engine,
      type,
      list.map((entry) => entry.id),
      numbers
    )
  }
}
