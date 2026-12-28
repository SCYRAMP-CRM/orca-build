// Why: who owns this computer, and who is signed in, must survive a restart; neither may hold a secret in the clear.
import { createHash, randomBytes } from 'node:crypto'
import {
  chmodSync,
  closeSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type { CrmIdentity } from './local-entry-crm'

export const LOCAL_ENTRY_DIR = 'local-entry'

export type OwnerRecord = CrmIdentity & { confirmedAt: number }
/** `none`: no owner file at all. `unreadable`: a file is there but cannot be read or understood; never treated as `none`. */
export type OwnerState =
  | { kind: 'none' }
  | { kind: 'owner'; owner: OwnerRecord }
  | { kind: 'unreadable' }

/** Seals a string with the host's secret store; null when this host cannot seal. */
export type Sealer = {
  seal(text: string): string | null
  unseal(sealed: string): string | null
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
}

function writeJson(path: string, value: unknown): void {
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600 })
  renameSync(temp, path)
  try {
    chmodSync(path, 0o600)
  } catch {
    // Windows keeps its own ACLs.
  }
}

const isText = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max

function identityOf(value: unknown): CrmIdentity | null {
  const row = value as Record<string, unknown> | null
  return row &&
    isText(row.userId, 128) &&
    isText(row.organizationId, 128) &&
    isText(row.displayName)
    ? { userId: row.userId, organizationId: row.organizationId, displayName: row.displayName }
    : null
}

export class OwnerStore {
  private readonly dir: string
  constructor(profile: string) {
    this.dir = join(profile, LOCAL_ENTRY_DIR)
  }

  private get file(): string {
    return join(this.dir, 'owner.json')
  }

  /** Read every time: the owner is repaired or forgotten from a command on this computer, with no restart. */
  state(): OwnerState {
    let text: string
    try {
      text = readFileSync(this.file, 'utf8')
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'ENOENT'
        ? { kind: 'none' }
        : { kind: 'unreadable' }
    }
    try {
      const value = JSON.parse(text.replace(/^\uFEFF/, '')) as { confirmedAt?: unknown } | null
      const identity = identityOf(value)
      return identity && typeof value?.confirmedAt === 'number'
        ? { kind: 'owner', owner: { ...identity, confirmedAt: value.confirmedAt } }
        : { kind: 'unreadable' }
    } catch {
      return { kind: 'unreadable' }
    }
  }

  /** The recorded owner, or null when there is none or the record cannot be read (nobody is the owner then). */
  owner(): OwnerRecord | null {
    const state = this.state()
    return state.kind === 'owner' ? state.owner : null
  }

  /**
   * Records `identity` as the owner only if no owner file exists. The whole file is written to a private name first and
   * then linked into place, so the owner file never exists half-written and of two callers exactly one wins.
   * `record` is the exact text this call wrote (with its own claim id): only that text can be taken back by `unclaim`.
   */
  claimRecord(
    identity: CrmIdentity,
    now = Date.now()
  ): { result: 'claimed'; record: string } | { result: 'exists' } {
    mkdirSync(this.dir, { recursive: true })
    const temp = `${this.file}.${randomBytes(6).toString('hex')}.claim`
    const record = JSON.stringify({
      version: 1,
      ...identity,
      confirmedAt: now,
      claimId: randomBytes(12).toString('hex')
    })
    writeFileSync(temp, record, { mode: 0o600 })
    try {
      linkSync(temp, this.file)
      return { result: 'claimed', record }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        return { result: 'exists' }
      }
      // A file system without hard links: create-only open. A crash between the open and the end of the write can leave
      // a damaged record there; it then refuses everybody until `forget` is run on this computer. A failed write is removed.
      let fd: number
      try {
        fd = openSync(this.file, 'wx', 0o600)
      } catch (second) {
        if ((second as NodeJS.ErrnoException).code === 'EEXIST') {
          return { result: 'exists' }
        }
        throw second
      }
      try {
        writeFileSync(fd, record)
      } catch (third) {
        closeSync(fd)
        rmSync(this.file, { force: true })
        throw third
      }
      closeSync(fd)
      return { result: 'claimed', record }
    } finally {
      rmSync(temp, { force: true })
    }
  }

  claim(identity: CrmIdentity, now = Date.now()): 'claimed' | 'exists' {
    return this.claimRecord(identity, now).result
  }

  /** Takes back a claim: removes the owner file only when it holds exactly the text that claim wrote. */
  unclaim(record: string): void {
    try {
      if (readFileSync(this.file, 'utf8') === record) {
        rmSync(this.file, { force: true })
      }
    } catch {
      // Nothing there, or not readable: nothing of ours to take back.
    }
  }
}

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
export function removeStaleEntryFiles(profile: string, now = Date.now()): number {
  const dir = join(profile, LOCAL_ENTRY_DIR)
  let removed = 0
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return 0
  }
  for (const name of names) {
    if (!STALE_FILES.some((pattern) => pattern.test(name))) {
      continue
    }
    try {
      const path = join(dir, name)
      const info = lstatSync(path)
      if (info.isFile() && now - info.mtimeMs > STALE_AFTER_MS) {
        rmSync(path, { force: true })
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

  constructor(
    profile: string,
    private readonly sealer: Sealer | null
  ) {
    this.path = join(profile, LOCAL_ENTRY_DIR, 'sessions.json')
    const file = readJson(this.path) as { sessions?: unknown } | null
    for (const row of Array.isArray(file?.sessions) ? (file.sessions as SessionFileRow[]) : []) {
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
        ...(isText(row.host, 270) ? { host: row.host } : {})
      })
      const cookie = row.sealedCookie && this.sealer?.unseal(row.sealedCookie)
      if (cookie) {
        this.cookies.set(row.handleHash, cookie)
      } else if (row.sealedCookie) {
        this.unopened.set(row.handleHash, row.sealedCookie)
      }
    }
  }

  private save(): void {
    mkdirSync(join(this.path, '..'), { recursive: true })
    const sessions: SessionFileRow[] = [...this.sessions].map(([hash, session]) => {
      const cookie = this.cookies.get(hash)
      const sealed = cookie ? this.sealer?.seal(cookie) : (this.unopened.get(hash) ?? null)
      return { ...session, handleHash: hash, ...(sealed ? { sealedCookie: sealed } : {}) }
    })
    writeJson(this.path, { version: 1, sessions })
  }

  create(
    identity: CrmIdentity,
    cookie: string,
    expiresAt: number,
    bindHash?: string,
    host?: string
  ): string {
    const handle = randomBytes(32).toString('base64url')
    const hash = handleHash(handle)
    this.sessions.set(hash, {
      ...identity,
      expiresAt,
      okAt: Date.now(),
      deviceIds: [],
      bindHash,
      host
    })
    this.cookies.set(hash, cookie)
    this.usedThisRun.add(hash)
    this.save()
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
    return { hash, session }
  }

  /** Whether this sign-in was made, or shown by a browser, since this process started. */
  usedSinceStart(hash: string): boolean {
    return this.usedThisRun.has(hash)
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

  update(hash: string, change: Partial<StoredSession>): void {
    const session = this.sessions.get(hash)
    if (session) {
      this.sessions.set(hash, { ...session, ...change })
      this.save()
    }
  }

  remove(hash: string): StoredSession | null {
    const session = this.sessions.get(hash) ?? null
    this.sessions.delete(hash)
    this.cookies.delete(hash)
    this.unopened.delete(hash)
    this.usedThisRun.delete(hash)
    if (session) {
      this.save()
    }
    return session
  }

  exists(): boolean {
    return existsSync(this.path) && statSync(this.path).size > 0
  }
}
