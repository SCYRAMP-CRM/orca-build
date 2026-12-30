import {
  getSecretStore,
  hasSecretStore
} from '../../../../../../shared/secure-storage/secret-store'
import { createLocalEntry, type LocalEntry, type LocalEntryRuntime } from './local-entry'
import type { Sealer } from './local-entry-store'

const CHECK_INTERVAL_MS = 60_000

let runtime: LocalEntryRuntime | null = null
let entry: LocalEntry | null = null
let timer: ReturnType<typeof setTimeout> | null = null

function hostSealer(): Sealer | null {
  if (!hasSecretStore() || !getSecretStore().isEncryptionAvailable()) {
    return null
  }
  return {
    seal: (text) => {
      try {
        return getSecretStore().encryptString(text).toString('base64')
      } catch {
        return null
      }
    },
    unseal: (sealed) => {
      try {
        return getSecretStore().decryptString(Buffer.from(sealed, 'base64'))
      } catch {
        return null
      }
    }
  }
}

/** The one entry for this server's profile; null for a process with no profile folder. */
export function getLocalEntry(): LocalEntry | null {
  const profile = process.env.ORCA_USER_DATA
  if (!profile) {
    return null
  }
  entry ??= createLocalEntry({ profile, runtime: () => runtime, sealer: hostSealer() })
  return entry
}

/** Called once the server can mint and remove its own devices; starts the minute-by-minute recheck. */
export function attachLocalEntryRuntime(port: LocalEntryRuntime): void {
  runtime = port
  if (timer) {
    return
  }
  const check = async (): Promise<void> => {
    const current = timer
    try {
      await getLocalEntry()?.checkSessions()
    } catch {
      // A failed check does not suppress subsequent revocation checks.
    }
    if (runtime && current === timer) {
      timer = setTimeout(check, CHECK_INTERVAL_MS).unref()
    }
  }
  timer = setTimeout(check, 5000).unref()
}

export function detachLocalEntryRuntime(): void {
  runtime = null
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
}
