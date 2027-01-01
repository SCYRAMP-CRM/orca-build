import type { PrimaryStateWriteOperationsRuntime } from './primary-state-write-runtime'
import type { StateSerializationSecretHandlingOperations } from './state-serialization-secret-handling'

export type PrimaryStateWriteOperationsContext = {
  runtime: PrimaryStateWriteOperationsRuntime
  serialization: StateSerializationSecretHandlingOperations
  /** Saves that failed since the last one that worked; spaces out the retries. */
  failedWrites?: number
  queuedSnapshot?: {
    completion: Promise<void>
    capture: {
      skipIfClean: boolean
      /** Save every domain, not just tracked ones. */
      allDomains: boolean
      pendingSnapshotFileWork: Promise<void> | null
    }
  }
}
