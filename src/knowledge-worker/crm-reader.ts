import type { Numbers } from './apply-plan.ts'
import type { Reader } from './run.ts'
import { CrmDatabase, type DatabaseSettings, keepFields } from './sources/crm-database.ts'
import { CRM_TYPES } from './sources/crm-types.ts'
import { putIds, putPage } from './sources/keep.ts'
import type { WorkerState } from './state.ts'
import type { Engine, Entry, Loose } from './types.ts'

const types: readonly string[] = CRM_TYPES
type Parts = { crm: CrmDatabase; state: WorkerState; engine: Engine; numbers: Numbers }

/**
 * The first time every record is read once; after that only what the CRM's change log says. The log's number is taken before the first
 * reading, so what changes meanwhile is read once more and never missed. Once a day all ids are compared, and everything is compared when
 * the log itself says that it missed something.
 */
export function crmReader(
  settings: DatabaseSettings,
  today: () => string = () => new Date().toLocaleDateString('sv')
): Reader {
  return async (state, engine, numbers) => {
    const crm = await CrmDatabase.open(settings)
    const parts = { crm, state, engine, numbers }
    try {
      if (state.mark('crm:log') === null) {
        await noteEndOfLog(parts)
      }
      if (state.mark('crm:fill') !== 'done') {
        await fill(parts)
        state.setMark('crm:checked', today())
      }
      const compare = await readLog(parts)
      if (compare.length > 0) {
        await compareAll(parts, compare)
      }
      if (state.mark('crm:checked') !== today()) {
        await checkIds(parts)
        state.setMark('crm:checked', today())
      }
    } finally {
      await crm.close()
    }
  }
}

async function noteEndOfLog({ crm, state }: Parts): Promise<void> {
  let last = 0
  for (let more = true; more;) {
    const page = await crm.log(last)
    more = page.more && page.last > last
    last = page.last
    state.setMark('crm:missed', String(page.missed))
  }
  state.setMark('crm:log', String(last))
}

async function fill({ crm, state, engine, numbers }: Parts): Promise<void> {
  const place = state.mark('crm:fill')
  await crm.read(types, place ? JSON.parse(place) : null, async (type, entries, after) => {
    await putPage(state, engine, type, entries, 'first', numbers)
    numbers.read = (numbers.read ?? 0) + entries.length
    state.setMark('crm:fill', JSON.stringify({ type, after }))
  })
  state.setMark('crm:fill', 'done')
}

const isLong = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && 'long' in value && 'md5' in value

/** Takes in every finished change and says which types must be compared as a whole. */
async function readLog({ crm, state, engine, numbers }: Parts): Promise<string[]> {
  const compare = new Set<string>()
  for (let more = true; more;) {
    const at = Number(state.mark('crm:log'))
    const page = await crm.log(at)
    const rows = page.rows
      .filter((row) => types.includes(row.type))
      .map((row) => ({
        ...row,
        was: row.id !== null && row.was ? keepFields(row.type, row.was) : row.was,
        now: row.now ? keepFields(row.type, row.now) : null
      })) as Record<string, Loose>[]
    const whole = new Map<string, Set<string>>()
    const need = (type: string, id: string): void =>
      void whole.set(type, (whole.get(type) ?? new Set()).add(id))
    if (rows.length > 0) {
      const answer = await engine.call('entries.log', { source: 'crm', rows, lastN: page.last })
      for (const { type, id } of answer.need as { type: string; id: string }[]) {
        need(type, id)
      }
    }
    const known = new Map(
      rows.map((row) => [`${row.type}:${row.id}`, state.record(row.type, String(row.id))])
    )
    for (const row of rows) {
      const key = `${row.type}:${row.id}`
      if (row.id === null) {
        compare.add(row.type)
      } else if (row.what === 'removed') {
        known.set(key, null)
        state.dropRecords(row.type, [row.id])
      } else if (!known.get(key) && row.what !== 'added') {
        need(row.type, row.id)
      } else {
        const fields = Object.entries(row.now ?? {})
        if (fields.some(([, value]) => isLong(value))) {
          need(row.type, row.id)
        }
        const entry: Entry = {
          type: row.type,
          id: row.id,
          changed: row.at,
          record: {
            ...known.get(key)?.record,
            ...Object.fromEntries(fields.filter(([, value]) => !isLong(value)))
          }
        }
        known.set(key, entry)
        state.putRecords([entry])
      }
    }
    for (const [type, ids] of whole) {
      await putPage(state, engine, type, await crm.some(type, [...ids]), 'compare', numbers)
    }
    if (page.missed > Number(state.mark('crm:missed') ?? 0)) {
      types.forEach((type) => compare.add(type))
    }
    state.setMark('crm:missed', String(page.missed))
    state.setMark('crm:log', String(Math.max(at, page.last)))
    numbers.logRows = (numbers.logRows ?? 0) + rows.length
    more = page.more && page.last > at
  }
  return [...compare]
}

/** Reads whole types again and writes only what differs or is gone. */
async function compareAll({ crm, state, engine, numbers }: Parts, which: string[]): Promise<void> {
  let ids: string[] = []
  let known = new Map<string, string>()
  let at = ''
  await crm.read(which, null, async (type, entries, after) => {
    if (type !== at) {
      at = type
      ids = []
      known = new Map(
        state.recordsOf(type).map((entry) => [entry.id, JSON.stringify(entry.record)])
      )
    }
    ids.push(...entries.map((entry) => entry.id))
    const fresh = entries.filter((entry) => known.get(entry.id) !== JSON.stringify(entry.record))
    await putPage(state, engine, type, fresh, 'compare', numbers)
    if (after === null) {
      await putIds(state, engine, type, ids, numbers)
    }
  })
  numbers.compared = which.length
}

/** Is a record gone or new that the log never spoke of? */
async function checkIds({ crm, state, engine, numbers }: Parts): Promise<void> {
  for (const type of types) {
    const ids = await crm.ids(type)
    if (ids) {
      const known = new Set(state.ids(type))
      const unknown = ids.filter((id) => !known.has(id))
      if (unknown.length > 0) {
        await putPage(state, engine, type, await crm.some(type, unknown), 'compare', numbers)
        numbers.foundByCheck = (numbers.foundByCheck ?? 0) + unknown.length
      }
      await putIds(state, engine, type, ids, numbers)
    }
  }
}
