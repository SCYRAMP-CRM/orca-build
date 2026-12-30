// Where the Accounts page's data is. Everything that identifies it lives in files on this host, never
// in Orca: a settings file in Orca's data folder names the two connection files (read in place, at the
// moment of use, never copied), the owner's id in that database, and any other database to ping.
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

export const ACCOUNTS_PAGE_SETTINGS_FILE = 'accounts-page.json'

const host = lazyZodSchema(() => z.string().regex(/^[A-Za-z0-9.-]{1,253}$|^::1$/))
const port = lazyZodSchema(() => z.number().int().min(1).max(65535))

const settingsSchema = lazyZodSchema(() =>
  z.object({
    connectionFile: z.string().min(1),
    passwordFile: z.string().min(1),
    personId: z.string().regex(/^[A-Za-z0-9._:@-]{1,80}$/),
    /** Verify the database's certificate against this authority. Without it the link is encrypted only. */
    certificateAuthorityFile: z.string().min(1).optional(),
    otherDatabases: z
      .array(
        z.object({
          label: z.string().min(1).max(60),
          host,
          port,
          /** Kept for old settings files; never requested by this server. */
          url: z.string().url().optional()
        })
      )
      .max(8)
      .default([])
  })
)

const connectionSchema = lazyZodSchema(() =>
  z.object({
    host,
    port,
    database: z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,62}$/),
    // Only the limited login made for these records: an administrator login is never used.
    user: z.string().regex(/^sad_app(\.[a-z0-9]+)?$/),
    schema: z.literal('sad')
  })
)

export type AccountsPageSettings = z.infer<typeof settingsSchema>

export type AccountsDatabaseLogin = {
  host: string
  port: number
  database: string
  user: string
  password: string
  certificateAuthority?: string
  /** Check the certificate even without a named authority (against this computer's trusted ones). The projects page sets it. */
  verifyCertificate?: boolean
  /** Refuse any sign-in that is not SCRAM proven by the server, also on this computer. The projects page sets it. */
  requireScram?: boolean
}

async function readText(path: string): Promise<string> {
  // Windows editors may add a byte-order mark.
  return (await readFile(path, 'utf8')).replace(/^\uFEFF/, '')
}

export async function accountsPageConfigured(dataDir: string): Promise<boolean> {
  return access(join(dataDir, ACCOUNTS_PAGE_SETTINGS_FILE)).then(
    () => true,
    () => false
  )
}

/** Null when a file is missing or wrong. The reason is not passed on: it could quote the file. */
export async function readAccountsPageSettings(
  dataDir: string
): Promise<AccountsPageSettings | null> {
  try {
    const raw = await readText(join(dataDir, ACCOUNTS_PAGE_SETTINGS_FILE))
    return settingsSchema.parse(JSON.parse(raw))
  } catch {
    return null
  }
}

export async function readAccountsDatabaseLogin(
  settings: AccountsPageSettings
): Promise<AccountsDatabaseLogin | null> {
  try {
    const connection = connectionSchema.parse(JSON.parse(await readText(settings.connectionFile)))
    const password = (await readText(settings.passwordFile)).split(/\r?\n/)[0].trim()
    if (!password) {
      return null
    }
    return {
      host: connection.host,
      port: connection.port,
      database: connection.database,
      user: connection.user,
      password,
      ...(settings.certificateAuthorityFile
        ? { certificateAuthority: await readText(settings.certificateAuthorityFile) }
        : {})
    }
  } catch {
    return null
  }
}
