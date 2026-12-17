import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeSecureJsonFile } from '../../shared/secure-storage/secure-file'
import { normalizeComputerAddress } from '../../shared/chat-names/computer-address'

const addressesPath = (userDataPath: string): string =>
  join(userDataPath, 'orca-chat-names-addresses.json')

/** Where each other computer's Orca can be opened, by that computer's id. Kept apart from the
 *  CRM copy, which a new connection replaces. Never sent to the CRM. */
export function readComputerAddresses(userDataPath: string): Record<string, string> {
  try {
    const parsed = JSON.parse(readFileSync(addressesPath(userDataPath), 'utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) {
      return {}
    }
    const result: Record<string, string> = {}
    for (const [deviceId, value] of Object.entries(parsed)) {
      const address = typeof value === 'string' ? normalizeComputerAddress(value) : null
      if (address) {
        result[deviceId] = address
      }
    }
    return result
  } catch {
    return {}
  }
}

/** Saves one computer's address; `null` removes it. Returns false for an address that is not a web address. */
export function writeComputerAddress(
  userDataPath: string,
  deviceId: string,
  address: string | null
): boolean {
  const next = { ...readComputerAddresses(userDataPath) }
  if (address === null) {
    delete next[deviceId]
  } else {
    const normalized = normalizeComputerAddress(address)
    if (!normalized) {
      return false
    }
    next[deviceId] = normalized
  }
  writeSecureJsonFile(addressesPath(userDataPath), next)
  return true
}
