// Why: the owner must still be able to sign in while other names are being guessed at in a flood. A name that has
// signed in as the owner before gets its own lane (own lock of five, no overall slow-down, own places at the CRM
// call). The names are kept only as keyed hashes (HMAC-SHA256 with a random key) in the private profile folder, so
// the file does not tell which account name is the owner's.
import { createHmac, randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LOCAL_ENTRY_DIR } from './local-entry-store'

const MAX_NAMES = 8

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

export class OwnerLane {
  private readonly dir: string
  private key: Buffer | null = null
  private hashes: string[] | null = null

  constructor(profile: string) {
    this.dir = join(profile, LOCAL_ENTRY_DIR)
  }

  private secret(): Buffer {
    if (!this.key) {
      const stored = readText(join(this.dir, 'lane.key'))
      if (stored && /^[0-9a-f]{64}$/.test(stored.trim())) {
        this.key = Buffer.from(stored.trim(), 'hex')
      } else {
        this.key = randomBytes(32)
        this.write('lane.key', this.key.toString('hex'))
      }
    }
    return this.key
  }

  private write(name: string, text: string): void {
    mkdirSync(this.dir, { recursive: true })
    const path = join(this.dir, name)
    writeFileSync(`${path}.tmp`, text, { mode: 0o600 })
    renameSync(`${path}.tmp`, path)
    try {
      chmodSync(path, 0o600)
    } catch {
      // Windows keeps its own ACLs.
    }
  }

  private hash(name: string): string {
    return createHmac('sha256', this.secret()).update(name.trim().toLowerCase()).digest('base64url')
  }

  private list(): string[] {
    if (!this.hashes) {
      try {
        const parsed: unknown = JSON.parse(readText(join(this.dir, 'lane.json')) ?? '[]')
        this.hashes = Array.isArray(parsed)
          ? parsed.filter((h): h is string => typeof h === 'string' && h.length < 64)
          : []
      } catch {
        this.hashes = []
      }
    }
    return this.hashes
  }

  has(name: string): boolean {
    return this.list().includes(this.hash(name))
  }

  /** After a sign-in as the owner. The newest eight names are kept. */
  add(name: string): void {
    const hash = this.hash(name)
    const next = [hash, ...this.list().filter((h) => h !== hash)].slice(0, MAX_NAMES)
    this.hashes = next
    this.write('lane.json', JSON.stringify(next))
  }
}
