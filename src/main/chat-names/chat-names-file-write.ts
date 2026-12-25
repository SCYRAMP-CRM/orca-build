import { rmSync } from 'node:fs'
import { writeSecureFile } from '../../shared/secure-storage/secure-file'
import { STATE_BACKUP_SUFFIX } from './chat-names-state-file'

/** Writes owner-only, and on the disk before it replaces the old file: a sudden shutdown once left
 *  the saved connection as a file of zero bytes. `keepSecondCopy` leaves one more, to read if the
 *  current one still cannot be. */
export function writeChatNamesFile(path: string, contents: string, keepSecondCopy: boolean): void {
  const write = (target: string): boolean =>
    writeSecureFile(target, contents, { ownerOnly: true, durable: true })
  if (!write(path)) {
    throw new Error('Cannot protect the local chat-name file')
  }
  if (!keepSecondCopy) {
    return
  }
  const backup = path + STATE_BACKUP_SUFFIX
  try {
    if (write(backup)) {
      return
    }
  } catch (error) {
    console.warn('[chat-names] second copy not written:', (error as Error).message)
  }
  // An older second copy could hold a key that has since been replaced.
  rmSync(backup, { force: true })
}
