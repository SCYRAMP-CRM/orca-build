// Why: who owns this computer, and who is signed in, must survive a restart; neither may hold a secret in the clear.
import { createHash, randomBytes } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import type { CrmIdentity } from './local-entry-crm'

export const LOCAL_ENTRY_DIR = 'local-entry'
const PENDING_TTL_MS = 60 * 60_000
const MAX_PENDING = 10

export type OwnerRecord = CrmIdentity & { confirmedAt: number }
export type PendingAccount = CrmIdentity & { at: number }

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

  private ensureDir(): void {
    mkdirSync(this.dir, { recursive: true })
  }

  /** Read every time: the owner is confirmed or forgotten from a command on this computer, with no restart. */
  owner(): OwnerRecord | null {
    const value = readJson(join(this.dir, 'owner.json')) as { confirmedAt?: unknown } | null
    const identity = identityOf(value)
    return identity && typeof value?.confirmedAt === 'number'
      ? { ...identity, confirmedAt: value.confirmedAt }
      : null
  }

  pending(now = Date.now()): PendingAccount[] {
    const file = readJson(join(this.dir, 'pending.json')) as { accounts?: unknown } | null
    const rows = Array.isArray(file?.accounts) ? file.accounts : []
    return rows.flatMap((row: { at?: unknown }) => {
      const identity = identityOf(row)
      return identity && typeof row.at === 'number' && row.at > now - PENDING_TTL_MS
        ? [{ ...identity, at: row.at }]
        : []
    })
  }

  /** A sign-in by an account that is not the owner. Only a person on this computer can turn it into the owner. */
  recordPending(identity: CrmIdentity, now = Date.now()): void {
    this.ensureDir()
    const others = this.pending(now).filter((row) => row.userId !== identity.userId)
    writeJson(join(this.dir, 'pending.json'), {
      version: 1,
      accounts: [{ ...identity, at: now }, ...others].slice(0, MAX_PENDING)
    })
  }
}

export type StoredSession = CrmIdentity & {
  expiresAt: number
  okAt: number
  deviceIds: string[]
  /** SHA-256 of the value the signed-in page keeps; the route that makes devices needs it as well as the cookie. */
  bindHash?: string
}

type SessionFileRow = StoredSession & { handleHash: string; sealedCookie?: string }

export const handleHash = (handle: string): string =>
  createHash('sha256').update(handle).digest('base64url')

export class SessionStore {
  private readonly path: string
  private readonly sessions = new Map<string, StoredSession>()
  /** The CRM credential of a session, kept to ask the CRM again. In memory, and sealed on disk when the host can. */
  private readonly cookies = new Map<string, string>()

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
        ...(isText(row.bindHash, 64) ? { bindHash: row.bindHash } : {})
      })
      const cookie = row.sealedCookie && this.sealer?.unseal(row.sealedCookie)
      if (cookie) {
        this.cookies.set(row.handleHash, cookie)
      }
    }
  }

  private save(): void {
    mkdirSync(join(this.path, '..'), { recursive: true })
    const sessions: SessionFileRow[] = [...this.sessions].map(([hash, session]) => {
      const cookie = this.cookies.get(hash)
      const sealed = cookie ? this.sealer?.seal(cookie) : null
      return { ...session, handleHash: hash, ...(sealed ? { sealedCookie: sealed } : {}) }
    })
    writeJson(this.path, { version: 1, sessions })
  }

  create(identity: CrmIdentity, cookie: string, expiresAt: number, bindHash?: string): string {
    const handle = randomBytes(32).toString('base64url')
    const hash = handleHash(handle)
    this.sessions.set(hash, { ...identity, expiresAt, okAt: Date.now(), deviceIds: [], bindHash })
    this.cookies.set(hash, cookie)
    this.save()
    return handle
  }

  get(handle: string | null, now = Date.now()): { hash: string; session: StoredSession } | null {
    if (!handle || handle.length > 64) {
      return null
    }
    const hash = handleHash(handle)
    const session = this.sessions.get(hash)
    return session && session.expiresAt > now ? { hash, session } : null
  }

  all(): { hash: string; session: StoredSession; cookie: string | null }[] {
    return [...this.sessions].map(([hash, session]) => ({
      hash,
      session,
      cookie: this.cookies.get(hash) ?? null
    }))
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
    if (session) {
      this.save()
    }
    return session
  }

  exists(): boolean {
    return existsSync(this.path) && statSync(this.path).size > 0
  }
}
