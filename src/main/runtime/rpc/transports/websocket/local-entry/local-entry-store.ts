// Why: who owns this computer, and who is signed in, must survive a restart; neither may hold a secret in the clear.
import { createHash, randomBytes } from 'node:crypto'
import {
  chmod,
  lstat,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { join } from 'node:path'
import type { CrmIdentity } from './local-entry-crm'

import { LOCAL_ENTRY_DIR, isText, identityOf } from './local-entry-owner-store'
export { LOCAL_ENTRY_DIR, type OwnerRecord, type OwnerState } from './local-entry-owner-store'
/** Seals a string with the host's secret store; null when this host cannot seal. */
export type Sealer = {
  seal(text: string): string | null
  unseal(sealed: string): string | null
}

async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
}

async function writeJson(path: string, value: unknown): Promise<void> {
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temp, JSON.stringify(value), { mode: 0o600 })
  await rename(temp, path)
  try {
    await chmod(path, 0o600)
  } catch {
    // Windows keeps its own ACLs.
  }
}

export { OwnerStore } from './local-entry-owner-store'

/** Files this feature leaves behind only when a process stops half way; nothing else is ever touched. */
const STALE_FILES = [
  /^owner\.json\.(?:[0-9a-f]{12}|\d{1,10})\.claim$/,
  /^sessions\.json\.[0-9a-f]{8}\.tmp$/,
  /^lane\.(?:json|key)\.tmp$/
]
const STALE_AFTER_MS = 60_000

/**
 * At start: removes this feature's own half-written files from its own folder. Only the exact names above, only plain
 * files, and only when older than a minute, so a claim another process is making right now is never in the way.
 */
export async function removeStaleEntryFiles(profile: string, now = Date.now()): Promise<number> {
  const dir = join(profile, LOCAL_ENTRY_DIR)
  let removed = 0
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return 0
  }
  for (const name of names) {
    if (!STALE_FILES.some((pattern) => pattern.test(name))) {
      continue
    }
    try {
      const path = join(dir, name)
      const info = await lstat(path)
      if (info.isFile() && now - info.mtimeMs > STALE_AFTER_MS) {
        await rm(path, { force: true })
        removed += 1
      }
    } catch {
      // Gone already, or not ours to remove.
    }
  }
  return removed
}

export type StoredSession = CrmIdentity & {
  expiresAt: number
  okAt: number
  deviceIds: string[]
  /** SHA-256 of the value the signed-in page keeps; the route that makes devices needs it as well as the cookie. */
  bindHash?: string
  /** The name (Host) this sign-in was made on, when it was a name from the list: the session is good on that name only. */
  host?: string
  /** A browser has shown it since the last sign-out here: after a restart the CRM's own yes is then enough to use it. */
  restartUse?: boolean
  /** The CRM was not reached for longer than the grace time: kept, but not usable until the CRM says yes again. */
  held?: boolean
}

type SessionFileRow = StoredSession & { handleHash: string; sealedCookie?: string }

export const handleHash = (handle: string): string =>
  createHash('sha256').update(handle).digest('base64url')

export class SessionStore {
  private readonly path: string
  private readonly sessions = new Map<string, StoredSession>()
  /** The CRM credential of a session, kept to ask the CRM again. In memory, and sealed on disk when the host can. */
  private readonly cookies = new Map<string, string>()
  /** Disk copies of credentials the host could not open at the start; kept as they are and tried again later. */
  private readonly unopened = new Map<string, string>()
  /** Sign-ins a request or a sign-in has used since this process started. Never saved: a restart empties it. */
  private readonly usedThisRun = new Set<string>()
  /** Sign-ins the CRM has said yes to since this process started. Never saved either. */
  private readonly confirmedThisRun = new Set<string>()

  constructor(
    profile: string,
    private readonly sealer: Sealer | null
  ) {
    this.path = join(profile, LOCAL_ENTRY_DIR, 'sessions.json')
    this.ready = this.load()
  }

  readonly ready: Promise<void>
  private writes = Promise.resolve()

  private async load(): Promise<void> {
    const loaded = await readJson(this.path)
    const file = loaded && typeof loaded === 'object' && 'sessions' in loaded ? loaded : null
    const rows: SessionFileRow[] = Array.isArray(file?.sessions) ? file.sessions : []
    for (const row of rows) {
      const identity = identityOf(row)
      if (!identity || !isText(row.handleHash, 64) || typeof row.expiresAt !== 'number') {
        continue
      }
      this.sessions.set(row.handleHash, {
        ...identity,
        expiresAt: row.expiresAt,
        okAt: typeof row.okAt === 'number' ? row.okAt : Date.now(),
        deviceIds: Array.isArray(row.deviceIds)
          ? row.deviceIds.filter((id) => isText(id, 128))
          : [],
        ...(isText(row.bindHash, 64) ? { bindHash: row.bindHash } : {}),
        ...(isText(row.host, 270) ? { host: row.host } : {}),
        ...(row.restartUse === true ? { restartUse: true } : {}),
        ...(row.held === true ? { held: true } : {})
      })
      const cookie = row.sealedCookie && this.sealer?.unseal(row.sealedCookie)
      if (cookie) {
        this.cookies.set(row.handleHash, cookie)
      } else if (row.sealedCookie) {
        this.unopened.set(row.handleHash, row.sealedCookie)
      }
    }
  }

  private async save(): Promise<void> {
    const sessions: SessionFileRow[] = [...this.sessions].map(([hash, session]) => {
      const cookie = this.cookies.get(hash)
      const sealed = cookie ? this.sealer?.seal(cookie) : (this.unopened.get(hash) ?? null)
      return { ...session, handleHash: hash, ...(sealed ? { sealedCookie: sealed } : {}) }
    })
    // Persist snapshots in mutation order, including revocations. A failed write cannot block the next save.
    const pending = this.writes.then(async () => {
      await mkdir(join(this.path, '..'), { recursive: true })
      await writeJson(this.path, { version: 1, sessions })
    })
    this.writes = pending.catch(() => {})
    await pending
  }

  async create(
    identity: CrmIdentity,
    cookie: string,
    expiresAt: number,
    bindHash?: string,
    host?: string
  ): Promise<string> {
    await this.ready
    const handle = randomBytes(32).toString('base64url')
    const hash = handleHash(handle)
    this.sessions.set(hash, {
      ...identity,
      expiresAt,
      okAt: Date.now(),
      deviceIds: [],
      bindHash,
      host,
      restartUse: true
    })
    this.cookies.set(hash, cookie)
    this.usedThisRun.add(hash)
    try {
      await this.save()
    } catch (error) {
      this.sessions.delete(hash)
      this.cookies.delete(hash)
      this.usedThisRun.delete(hash)
      throw error
    }
    return handle
  }

  get(handle: string | null, now = Date.now()): { hash: string; session: StoredSession } | null {
    if (!handle || handle.length > 64) {
      return null
    }
    const hash = handleHash(handle)
    const session = this.sessions.get(hash)
    if (!session || session.expiresAt <= now) {
      return null
    }
    this.usedThisRun.add(hash)
    if (session.restartUse) {
      return { hash, session }
    }
    const shown = { ...session, restartUse: true }
    this.sessions.set(hash, shown)
    void this.save().catch(() => {})
    return { hash, session: shown }
  }

  /** The sign-in of this cookie if it is held. Looking here does not count as a browser showing it. */
  heldSession(handle: string | null, now = Date.now()): StoredSession | null {
    const session = handle && handle.length <= 64 ? this.sessions.get(handleHash(handle)) : null
    return session?.held && session.expiresAt > now ? session : null
  }

  /** Whether this sign-in was made, or shown by a browser, since this process started. */
  has(hash: string): boolean {
    return this.sessions.has(hash)
  }

  usedSinceStart(hash: string): boolean {
    return this.usedThisRun.has(hash)
  }

  confirm(hash: string): void {
    if (this.sessions.has(hash)) {
      this.confirmedThisRun.add(hash)
    }
  }

  confirmedSinceStart(hash: string): boolean {
    return this.confirmedThisRun.has(hash)
  }

  /** After a sign-out: none is used after a restart until its own browser shows it again. */
  async forgetRestartUse(): Promise<void> {
    for (const [hash, session] of this.sessions) {
      this.sessions.set(hash, { ...session, restartUse: false })
    }
    await this.save()
  }

  all(): { hash: string; session: StoredSession; cookie: string | null }[] {
    return [...this.sessions].map(([hash, session]) => ({
      hash,
      session,
      cookie: this.cookieOf(hash)
    }))
  }

  private cookieOf(hash: string): string | null {
    const sealed = this.unopened.get(hash)
    const opened = sealed ? this.sealer?.unseal(sealed) : null
    if (opened) {
      this.cookies.set(hash, opened)
      this.unopened.delete(hash)
    }
    return this.cookies.get(hash) ?? null
  }

  async update(hash: string, change: Partial<StoredSession>): Promise<void> {
    const session = this.sessions.get(hash)
    if (session) {
      this.sessions.set(hash, { ...session, ...change })
      await this.save()
    }
  }

  async remove(hash: string): Promise<StoredSession | null> {
    const session = this.sessions.get(hash) ?? null
    this.sessions.delete(hash)
    this.cookies.delete(hash)
    this.unopened.delete(hash)
    this.usedThisRun.delete(hash)
    this.confirmedThisRun.delete(hash)
    if (session) {
      await this.save()
    }
    return session
  }

  async exists(): Promise<boolean> {
    return stat(this.path).then(
      (info) => info.size > 0,
      () => false
    )
  }
}
