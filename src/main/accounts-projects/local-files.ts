// The two small files this page keeps in the server's data folder (folder `accounts-projects`): the saved connection and the
// ENV key, each sealed for this Windows user. The file also holds a few public flags (when saved, whether a CA file is
// used) so the page can say so without unsealing anything.
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeSecureFile } from '../../shared/secure-storage/secure-file'
import type {
  ConnectionForm,
  ConnectionSummary
} from '../../shared/accounts-page/accounts-connection-types'
import { parseKey } from '../accounts-tabs/crypto-v1'
import { AccountsHttpError } from './errors'
import type { Sealer } from './sealer'

export const ACCOUNTS_FOLDER = 'accounts-projects'
const CONNECTION_FILE = 'connection.json'
const KEY_FILE = 'env-key.json'

type ConnectionFile = {
  version: 1
  savedAt: string
  hasCa: boolean
  personIdTyped?: boolean
  sealed: string
}
type KeyFile = { version: 1; savedAt: string; sealed: string }

function readJson<T>(path: string): T | null {
  try {
    if (!existsSync(path)) {
      return null
    }
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as T
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

export function createLocalFiles(args: {
  dataDir: string
  sealer: Sealer
  now?: () => Date
  /** Keep a file only if it could be restricted to this Windows user. On by default; a test folder turns it off. */
  ownerOnly?: boolean
}) {
  const folder = join(args.dataDir, ACCOUNTS_FOLDER)
  const now = args.now ?? (() => new Date())
  const connectionPath = join(folder, CONNECTION_FILE)
  const keyPath = join(folder, KEY_FILE)
  const write = (path: string, value: unknown): void => {
    const mustBePrivate = args.ownerOnly !== false
    const restricted = writeSecureFile(path, JSON.stringify(value), { ownerOnly: mustBePrivate })
    if (mustBePrivate && !restricted) {
      // The file could not be restricted to this Windows user: it is not left behind.
      rmSync(path, { force: true })
      throw new AccountsHttpError(
        'unavailable',
        'This computer could not keep the file private to your Windows user, so nothing was saved.'
      )
    }
  }
  return {
    connectionSummary(): ConnectionSummary {
      const file = readJson<ConnectionFile>(connectionPath)
      return file?.sealed
        ? {
            saved: true,
            savedAt: file.savedAt,
            hasCa: file.hasCa === true,
            hasKey: readJson<KeyFile>(keyPath)?.sealed !== undefined,
            personIdTyped: file.personIdTyped === true
          }
        : { saved: false, savedAt: null, hasCa: false, hasKey: false, personIdTyped: false }
    },
    async saveConnection(form: ConnectionForm): Promise<void> {
      // The key is kept in its own sealed file, never together with the connection.
      const { keyText: _key, ...kept } = form
      const sealed = await args.sealer.seal(JSON.stringify(kept))
      write(connectionPath, {
        version: 1,
        savedAt: now().toISOString(),
        hasCa: Boolean(form.caPem),
        personIdTyped: Boolean(form.personId),
        sealed
      } satisfies ConnectionFile)
    },
    /** Null when none is saved or it cannot be opened (another Windows user, a wiped profile). */
    async loadConnection(): Promise<ConnectionForm | null> {
      const file = readJson<ConnectionFile>(connectionPath)
      if (!file?.sealed) {
        return null
      }
      try {
        const { keyText: _unused, ...form } = JSON.parse(
          await args.sealer.open(file.sealed)
        ) as ConnectionForm
        return form
      } catch {
        return null
      }
    },
    /** Any other small thing kept sealed in this folder (the list of gifts, the second database). Names only: `name` is a fixed word of ours. */
    async saveSealed(name: string, value: unknown): Promise<void> {
      const sealed = await args.sealer.seal(JSON.stringify(value))
      write(join(folder, `${name}.json`), { version: 1, savedAt: now().toISOString(), sealed })
    },
    /** Null when none is saved or it cannot be opened. */
    async loadSealed<T>(name: string): Promise<T | null> {
      const file = readJson<{ sealed?: string }>(join(folder, `${name}.json`))
      if (!file?.sealed) {
        return null
      }
      try {
        return JSON.parse(await args.sealer.open(file.sealed)) as T
      } catch {
        return null
      }
    },
    forgetSealed(name: string): void {
      rmSync(join(folder, `${name}.json`), { force: true })
    },
    forgetConnection(): void {
      rmSync(connectionPath, { force: true })
    },
    hasKey(): boolean {
      return readJson<KeyFile>(keyPath)?.sealed !== undefined
    },
    async loadKey(): Promise<Buffer | null> {
      const file = readJson<KeyFile>(keyPath)
      if (!file?.sealed) {
        return null
      }
      try {
        return parseKey(await args.sealer.open(file.sealed))
      } catch {
        return null
      }
    },
    async saveKey(key: Buffer): Promise<void> {
      const sealed = await args.sealer.seal(key.toString('base64'))
      write(keyPath, { version: 1, savedAt: now().toISOString(), sealed } satisfies KeyFile)
    },
    ensureFolder(): void {
      mkdirSync(folder, { recursive: true })
    }
  }
}

export type LocalFiles = ReturnType<typeof createLocalFiles>
