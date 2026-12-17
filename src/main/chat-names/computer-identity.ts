import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

/** One lasting id per Orca data folder, shared with the usage page: whichever feature runs first
 *  writes `orca-computer.json`, and neither rewrites it. */
export const COMPUTER_IDENTITY_FILE = 'orca-computer.json'

const DEVICE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{3,99}$/

export function readOrCreateComputerId(userDataPath: string): string {
  const path = join(userDataPath, COMPUTER_IDENTITY_FILE)
  mkdirSync(userDataPath, { recursive: true })
  try {
    // `wx`: create only, so two features starting together end with one id.
    writeFileSync(path, `${JSON.stringify({ deviceId: randomUUID() })}\n`, { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error
    }
  }
  const { deviceId } = JSON.parse(readFileSync(path, 'utf8')) as { deviceId?: unknown }
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) {
    // Never replaced: the CRM already files this computer's rows under whatever was there.
    throw new Error(`${COMPUTER_IDENTITY_FILE} has no usable deviceId`)
  }
  return deviceId
}

/** The name this computer is listed under in the CRM and shown next to each of its threads: the
 *  computer's own name, or the owner's `ORCA_COMPUTER_NAME` when set (for example "Laptop"). */
export function computerName(env: NodeJS.ProcessEnv = process.env): string {
  return env.ORCA_COMPUTER_NAME?.trim().slice(0, 80) || hostname() || 'Unnamed computer'
}
