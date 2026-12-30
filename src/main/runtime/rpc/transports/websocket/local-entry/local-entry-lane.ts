// Why: the owner must still be able to sign in while other names are being guessed at in a flood. A name that has
// signed in as the owner before gets its own lane (own lock of five, no overall slow-down, own places at the CRM
// call). The names are kept only as keyed hashes (HMAC-SHA256 with a random key) in the private profile folder, so
// the file does not tell which account name is the owner's.
import { createHmac, randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { LOCAL_ENTRY_DIR } from './local-entry-store'

const MAX_NAMES = 8

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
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

  private loading?: Promise<void>
  private writes = Promise.resolve()

  private async load(): Promise<void> {
    const [stored, saved] = await Promise.all([
      readText(join(this.dir, 'lane.key')),
      readText(join(this.dir, 'lane.json'))
    ])
    if (stored && /^[0-9a-f]{64}$/.test(stored.trim())) {
      this.key = Buffer.from(stored.trim(), 'hex')
    } else {
      this.key = randomBytes(32)
      await this.write('lane.key', this.key.toString('hex'))
    }
    try {
      const parsed: unknown = JSON.parse(saved ?? '[]')
      this.hashes = Array.isArray(parsed)
        ? parsed.filter((h): h is string => typeof h === 'string' && h.length < 64)
        : []
    } catch {
      this.hashes = []
    }
  }

  private async write(name: string, text: string): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const path = join(this.dir, name)
    await writeFile(`${path}.tmp`, text, { mode: 0o600 })
    await rename(`${path}.tmp`, path)
    try {
      await chmod(path, 0o600)
    } catch {
      // Windows keeps its own ACLs.
    }
  }

  private async hash(name: string): Promise<string> {
    await (this.loading ??= this.load().catch((error) => {
      this.loading = undefined
      throw error
    }))
    if (!this.key) {
      throw new Error('Missing lane key')
    }
    return createHmac('sha256', this.key).update(name.trim().toLowerCase()).digest('base64url')
  }

  async has(name: string): Promise<boolean> {
    const hash = await this.hash(name)
    return this.hashes?.includes(hash) ?? false
  }

  /** After a sign-in as the owner. The newest eight names are kept. */
  async add(name: string): Promise<void> {
    const hash = await this.hash(name)
    const pending = this.writes.then(async () => {
      const next = [hash, ...(this.hashes ?? []).filter((h) => h !== hash)].slice(0, MAX_NAMES)
      await this.write('lane.json', JSON.stringify(next))
      this.hashes = next
    })
    this.writes = pending.catch(() => {})
    await pending
  }
}
