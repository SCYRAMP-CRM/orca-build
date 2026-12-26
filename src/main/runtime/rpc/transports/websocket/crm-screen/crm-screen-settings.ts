// Why: the CRM's own screens are a separate package that is never part of a release. This computer names the package in one
// small file of its profile folder; without that file nothing here changes, and a package that is not there yet is said
// plainly instead of being a crash.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'

export const CRM_SCREEN_SWITCH_FILE = 'crm-screens.json'
const PACKAGE_ID = /^[0-9a-f]{24}$/
const CACHE_MS = 3000

export type CrmScreenSettings = { runtimeDir: string; packageId: string }

export type CrmScreenSwitch =
  | { state: 'off' }
  | { state: 'bad'; reason: string }
  | { state: 'on'; settings: CrmScreenSettings; installed: boolean }

export function readCrmScreenSwitch(profile: string): CrmScreenSwitch {
  const path = join(profile, CRM_SCREEN_SWITCH_FILE)
  if (!existsSync(path)) {
    return { state: 'off' }
  }
  try {
    if (statSync(path).size > 4096) {
      return { state: 'bad', reason: 'The CRM screens settings file is too large.' }
    }
    const raw = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) as Record<
      string,
      unknown
    >
    const { runtimeDir, packageId } = raw
    if (typeof runtimeDir !== 'string' || !isAbsolute(runtimeDir)) {
      return { state: 'bad', reason: 'The CRM screens settings do not name a folder.' }
    }
    if (typeof packageId !== 'string' || !PACKAGE_ID.test(packageId)) {
      return { state: 'bad', reason: 'The CRM screens settings do not name a package.' }
    }
    return {
      state: 'on',
      settings: { runtimeDir, packageId },
      installed: existsSync(join(runtimeDir, packageId, 'server.js'))
    }
  } catch {
    return { state: 'bad', reason: 'The CRM screens settings file cannot be read.' }
  }
}

/** The switch file is read again every few seconds, so installing or removing it needs no restart. */
export function createCrmScreenSwitchReader(
  profile: string | undefined,
  now: () => number = Date.now
): () => CrmScreenSwitch {
  let cached: { at: number; value: CrmScreenSwitch } | null = null
  return () => {
    if (!profile) {
      return { state: 'off' }
    }
    const at = now()
    if (!cached || at - cached.at > CACHE_MS) {
      cached = { at, value: readCrmScreenSwitch(profile) }
    }
    return cached.value
  }
}
