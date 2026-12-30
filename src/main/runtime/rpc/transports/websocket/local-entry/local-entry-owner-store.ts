// Why: who owns this computer, and who is signed in, must survive a restart; neither may hold a secret in the clear.
import { randomBytes } from 'node:crypto'
import { link, mkdir, open, readFile, rm, writeFile, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import type { CrmIdentity } from './local-entry-crm'

export const LOCAL_ENTRY_DIR = 'local-entry'

export type OwnerRecord = CrmIdentity & { confirmedAt: number }
/** `none`: no owner file at all. `unreadable`: a file is there but cannot be read or understood; never treated as `none`. */
export type OwnerState =
  | { kind: 'none' }
  | { kind: 'owner'; owner: OwnerRecord }
  | { kind: 'unreadable' }

export const isText = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max

export function identityOf(value: unknown): CrmIdentity | null {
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
  async state(): Promise<OwnerState> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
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
  async owner(): Promise<OwnerRecord | null> {
    const state = await this.state()
    return state.kind === 'owner' ? state.owner : null
  }

  /**
   * Records `identity` as the owner only if no owner file exists. The whole file is written to a private name first and
   * then linked into place, so the owner file never exists half-written and of two callers exactly one wins.
   * `record` is the exact text this call wrote (with its own claim id): only that text can be taken back by `unclaim`.
   */
  async claimRecord(
    identity: CrmIdentity,
    now = Date.now()
  ): Promise<{ result: 'claimed'; record: string } | { result: 'exists' }> {
    await mkdir(this.dir, { recursive: true })
    const temp = `${this.file}.${randomBytes(6).toString('hex')}.claim`
    const record = JSON.stringify({
      version: 1,
      ...identity,
      confirmedAt: now,
      claimId: randomBytes(12).toString('hex')
    })
    await writeFile(temp, record, { mode: 0o600 })
    try {
      await link(temp, this.file)
      return { result: 'claimed', record }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        return { result: 'exists' }
      }
      // A file system without hard links: create-only open. A crash between the open and the end of the write can leave
      // a damaged record there; it then refuses everybody until `forget` is run on this computer. A failed write is removed.
      let fd: FileHandle
      try {
        fd = await open(this.file, 'wx', 0o600)
      } catch (second) {
        if ((second as NodeJS.ErrnoException).code === 'EEXIST') {
          return { result: 'exists' }
        }
        throw second
      }
      try {
        await writeFile(fd, record)
      } catch (third) {
        await fd.close()
        await rm(this.file, { force: true })
        throw third
      }
      await fd.close()
      return { result: 'claimed', record }
    } finally {
      await rm(temp, { force: true })
    }
  }

  async claim(identity: CrmIdentity, now = Date.now()): Promise<'claimed' | 'exists'> {
    return (await this.claimRecord(identity, now)).result
  }

  /** Takes back a claim: removes the owner file only when it holds exactly the text that claim wrote. */
  async unclaim(record: string): Promise<void> {
    try {
      if ((await readFile(this.file, 'utf8')) === record) {
        await rm(this.file, { force: true })
      }
    } catch {
      // Nothing there, or not readable: nothing of ours to take back.
    }
  }
}
