// Why: the CRM's own screens are a separate package that is never part of a release. This computer names the package in one
// small file of its profile folder; without that file nothing here changes, and a package that is not there yet is said
// plainly instead of being a crash.
import { access, open } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

export const CRM_SCREEN_SWITCH_FILE = 'crm-screens.json'
const PACKAGE_ID = /^[0-9a-f]{24}$/
const CACHE_MS = 3000
const MAX_SETTINGS_BYTES = 4096

export type CrmScreenSettings = { runtimeDir: string; packageId: string }

export type CrmScreenSwitch =
  | { state: 'off' }
  | { state: 'bad'; reason: string }
  | { state: 'on'; settings: CrmScreenSettings; installed: boolean }

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false
  )
}

export async function readCrmScreenSwitch(profile: string): Promise<CrmScreenSwitch> {
  const path = join(profile, CRM_SCREEN_SWITCH_FILE)
  if (!(await exists(path))) {
    return { state: 'off' }
  }
  try {
    let text: string
    const file = await open(path, 'r')
    try {
      const buffer = Buffer.alloc(MAX_SETTINGS_BYTES + 1)
      const size = (await file.stat()).size
      const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
      if (size > MAX_SETTINGS_BYTES || bytesRead > MAX_SETTINGS_BYTES) {
        return { state: 'bad', reason: 'The CRM screens settings file is too large.' }
      }
      text = buffer.toString('utf8', 0, bytesRead)
    } finally {
      await file.close()
    }
    const raw: Record<string, unknown> = JSON.parse(text.replace(/^\uFEFF/, ''))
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
      installed: await exists(join(runtimeDir, packageId, 'server.js'))
    }
  } catch {
    return { state: 'bad', reason: 'The CRM screens settings file cannot be read.' }
  }
}

/** The switch file is read again every few seconds, so installing or removing it needs no restart. */
export function createCrmScreenSwitchReader(
  profile: string | undefined,
  now: () => number = Date.now
): () => Promise<CrmScreenSwitch> {
  let cached: { at: number; value: Promise<CrmScreenSwitch> } | null = null
  return async () => {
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
