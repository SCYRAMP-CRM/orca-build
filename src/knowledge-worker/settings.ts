import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunSettings } from './run.ts'
import type { DatabaseSettings } from './sources/crm-database.ts'

/** `worker\settings.json` in the engine's data folder. It names files and hours; it never holds a password or a key. */
export type WorkerSettings = RunSettings & {
  /** The CRM's read-only role: where its sign-in file lies, never what is in it. */
  crm: DatabaseSettings | null
  /** Local time, for example 02:00; the run ends itself at `until`. */
  night: { at: string; until: string }
  /** Minutes between two light runs; 0 switches them off. */
  lightEvery: number
}

const USUAL: Omit<WorkerSettings, 'orcaData' | 'crm'> = {
  rootName: 'Scyramp',
  start: [],
  stopAtWeekPercent: 70,
  dailyTokens: { firstNights: 3, first: 400_000, later: 100_000 },
  chatDays: 7,
  // Chats are read only once the owner has said yes and the number stands in the settings file.
  chatsANight: 0,
  night: { at: '01:30', until: '07:00' },
  lightEvery: 0
}

export function readSettings(folder: string): WorkerSettings {
  const file = join(folder, 'worker', 'settings.json')
  const given = existsSync(file)
    ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<WorkerSettings>)
    : {}
  return { orcaData: null, crm: null, ...USUAL, ...given }
}

const minutes = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

/** Whether `now` lies in the night's hours; the hours may pass midnight. */
export function isNight({ at, until }: WorkerSettings['night'], now: Date): boolean {
  const from = minutes(at)
  const to = minutes(until)
  const is = now.getHours() * 60 + now.getMinutes()
  return from <= to ? is >= from && is < to : is >= from || is < to
}

/** The night a moment belongs to, so one night is run once: the date on which its hours began. */
export function nightOf({ at }: WorkerSettings['night'], now: Date): string {
  const day = new Date(now)
  if (now.getHours() * 60 + now.getMinutes() < minutes(at)) {
    day.setDate(day.getDate() - 1)
  }
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
}
