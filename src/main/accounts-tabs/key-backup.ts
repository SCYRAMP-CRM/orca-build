// A backup of the key for the owner to keep elsewhere: the key sealed by a passphrase of their own (scrypt + AES-256-GCM). The
// passphrase is never kept. Restoring is "Load the key file": the backup is opened outside Orca, or the original key file is used.
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import { invalid } from '../accounts-projects/errors'

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number }
) => Promise<Buffer>

export const MIN_PASSPHRASE = 12
// About 0.15 s a guess on this computer: slow enough that a stolen backup file is not a quick thing to guess at.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }

/** A passphrase that is long enough, not one repeated character, and with more than a few different characters. */
export function passphraseProblem(passphrase: string): string | null {
  if (passphrase.length < MIN_PASSPHRASE) {
    return `The passphrase needs at least ${MIN_PASSPHRASE} characters.`
  }
  if (new Set(passphrase).size < 6 || /^(.{1,3})\1+$/.test(passphrase)) {
    return 'That passphrase is too simple. Use a sentence of your own.'
  }
  return null
}

export async function makeKeyBackup(key: Buffer, passphrase: string): Promise<string> {
  const problem = passphraseProblem(passphrase)
  if (problem) {
    throw invalid(problem, 'passphrase')
  }
  const salt = randomBytes(16)
  const wrapKey = await scryptAsync(passphrase.normalize('NFKC'), salt, 32, COST)
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', wrapKey, nonce)
  cipher.setAAD(Buffer.from('orca-accounts-key-backup-v2'))
  const body = Buffer.concat([cipher.update(key), cipher.final()])
  return `${JSON.stringify(
    {
      kind: 'orca-accounts-key-backup',
      version: 2,
      kdf: 'scrypt',
      N: COST.N,
      r: COST.r,
      p: COST.p,
      salt: salt.toString('base64'),
      nonce: nonce.toString('base64'),
      data: Buffer.concat([body, cipher.getAuthTag()]).toString('base64')
    },
    null,
    2
  )}\n`
}

/** The key from a backup file and its passphrase. Only our own cost settings are used: a file cannot ask for a huge scrypt. */
export async function openKeyBackup(file: string, passphrase: string): Promise<Buffer> {
  const refuse = (): never => {
    throw invalid('That file or passphrase does not work.', 'passphrase')
  }
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(file) as Record<string, unknown>
  } catch {
    return refuse()
  }
  if (
    parsed.kind !== 'orca-accounts-key-backup' ||
    parsed.version !== 2 ||
    parsed.kdf !== 'scrypt'
  ) {
    return refuse()
  }
  try {
    const salt = Buffer.from(String(parsed.salt), 'base64')
    const nonce = Buffer.from(String(parsed.nonce), 'base64')
    const data = Buffer.from(String(parsed.data), 'base64')
    if (salt.length !== 16 || nonce.length !== 12 || data.length !== 48) {
      return refuse()
    }
    const wrapKey = await scryptAsync(passphrase.normalize('NFKC'), salt, 32, COST)
    const decipher = createDecipheriv('aes-256-gcm', wrapKey, nonce)
    decipher.setAAD(Buffer.from('orca-accounts-key-backup-v2'))
    decipher.setAuthTag(data.subarray(32))
    return Buffer.concat([decipher.update(data.subarray(0, 32)), decipher.final()])
  } catch {
    return refuse()
  }
}
