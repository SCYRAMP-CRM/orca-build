import type { Entry } from '../types.ts'

/** The records, by type and id, with the small reads every rule needs. */
export class Book {
  private readonly byType = new Map<string, Entry[]>()
  private readonly byId = new Map<string, Entry>()

  constructor(entries: Entry[]) {
    for (const entry of entries) {
      const list = this.byType.get(entry.type)
      if (list) {
        list.push(entry)
      } else {
        this.byType.set(entry.type, [entry])
      }
      this.byId.set(`${entry.type}:${entry.id}`, entry)
    }
  }

  /** Records that are switched on. */
  all(type: string): Entry[] {
    return (this.byType.get(type) ?? []).filter((entry) => entry.record.is_disabled !== true)
  }

  get(type: string, id: unknown): Entry | undefined {
    const entry = typeof id === 'string' ? this.byId.get(`${type}:${id}`) : undefined
    return entry && entry.record.is_disabled !== true ? entry : undefined
  }
}

export function str(entry: Entry | undefined, field: string): string {
  const value = entry?.record[field]
  return typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''
}

export const day = (value: string): string | null => /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] ?? null

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
export function niceDay(value: string): string {
  const [y, m, d] = (day(value) ?? '').split('-')
  return y && m && d ? `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : ''
}

/** 125000 -> 1,25,000 */
export function rupees(value: string): string {
  const n = Number(value)
  return value !== '' && Number.isFinite(n)
    ? `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : ''
}

/** `one_cal`, `CONSULTANCY` -> `One cal`, `Consultancy`; a name with its own capitals stays. */
export function nice(name: string): string {
  const text = name.replace(/[_\s]+/g, ' ').trim()
  const calm = text === text.toUpperCase() && text.length > 4 ? text.toLowerCase() : text
  return calm.charAt(0).toUpperCase() + calm.slice(1)
}

export function personName(entry: Entry | undefined): string {
  return (
    str(entry, 'full_name') ||
    [str(entry, 'first_name'), str(entry, 'last_name')].filter(Boolean).join(' ') ||
    str(entry, 'username')
  )
}

export const sameName = (a: string, b: string): boolean => {
  const key = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  return key(a) !== '' && key(a) === key(b)
}
