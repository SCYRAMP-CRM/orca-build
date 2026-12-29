// Test helpers: a throwaway local Postgres is started by the person running the tests, with the records' own migrations (kept
// outside this repository, named by ACCOUNTS_TEST_MIGRATIONS) already available. Nothing runs without them. All data is made up.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ConnectionForm } from '../../shared/accounts-page/accounts-connection-types'
import { createLocalFiles } from '../accounts-projects/local-files'
import type { Sealer } from '../accounts-projects/sealer'
import { createCodebaseTabs } from './codebase-tabs'
import { createAccountsCodebases } from './codebases'
import { createAccountsCodebaseWrite } from './codebase-write'
import { createAccountsDatabases } from './databases'
import { createAccountsEmail } from './email'
import { createAccountsEmailWrite } from './email-write'
import { createAccountsPlatforms } from './platforms'
import { createAccountsPlatformWrite } from './platform-write'
import { createConnectionService } from './connection-service'
import { encryptPassword } from './crypto-v1'
import { createDbSource } from './db-source'

export const PG_PORT = Number(process.env.ACCOUNTS_TEST_PG_PORT ?? 0)
export const PG_BIN = process.env.ACCOUNTS_TEST_PG_BIN ?? ''
export const PG_ADMIN_PASSWORD = process.env.ACCOUNTS_TEST_PG_ADMIN_PASSWORD ?? ''
export const PG_CERTS = process.env.ACCOUNTS_TEST_PG_CERTS ?? ''
export const PG_LOG = process.env.ACCOUNTS_TEST_PG_LOG ?? ''
export const MIGRATIONS = process.env.ACCOUNTS_TEST_MIGRATIONS ?? ''
export const APP_PASSWORD = process.env.ACCOUNTS_TEST_APP_PASSWORD ?? ''
export const pgAvailable =
  PG_PORT > 0 && PG_BIN !== '' && PG_ADMIN_PASSWORD !== '' && MIGRATIONS !== ''

export function psql(
  database: string,
  sql: string,
  user = 'testowner',
  password = PG_ADMIN_PASSWORD
): string {
  return execFileSync(
    join(PG_BIN, 'psql.exe'),
    [
      '-h',
      '127.0.0.1',
      '-p',
      String(PG_PORT),
      '-U',
      user,
      '-d',
      database,
      '-Atq',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      sql
    ],
    { env: { ...process.env, PGPASSWORD: password }, encoding: 'utf8', timeout: 60_000 }
  )
}

export function psqlFile(database: string, file: string): void {
  execFileSync(
    join(PG_BIN, 'psql.exe'),
    [
      '-h',
      '127.0.0.1',
      '-p',
      String(PG_PORT),
      '-U',
      'testowner',
      '-d',
      database,
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      file
    ],
    {
      env: { ...process.env, PGPASSWORD: PG_ADMIN_PASSWORD },
      encoding: 'utf8',
      timeout: 60_000,
      stdio: 'pipe'
    }
  )
}

/** A throwaway database made with the records' own migrations, in order. */
export function originalDatabase(): { name: string } {
  const name = `rec_t_${randomBytes(4).toString('hex')}`
  psql('postgres', `create database ${name}`)
  for (const file of readdirSync(MIGRATIONS)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .sort()) {
    psqlFile(name, join(MIGRATIONS, file))
  }
  return { name }
}

export const emptyDatabase = (): { name: string } => {
  const name = `rec_e_${randomBytes(4).toString('hex')}`
  psql('postgres', `create database ${name}`)
  return { name }
}

export function dropDatabase(db: { name: string }): void {
  try {
    psql('postgres', `drop database if exists ${db.name} with (force)`)
  } catch {
    // The throwaway server is removed as a whole afterwards.
  }
}

export const formFor = (
  db: { name: string },
  extra: Partial<ConnectionForm> = {}
): ConnectionForm => ({
  host: 'localhost',
  port: PG_PORT,
  database: db.name,
  user: 'sad_app',
  password: APP_PASSWORD,
  caPem: readFileSync(join(PG_CERTS, 'ca.pem'), 'utf8'),
  ...extra
})

/** Seals with a random key made for the test: the same job as the Windows user's secret store, for a test. */
export function fakeSealer(): Sealer {
  const key = randomBytes(32)
  const mask = (text: Buffer): Buffer => Buffer.from(text.map((byte, i) => byte ^ key[i % 32]))
  return {
    seal: async (text) => `t:${mask(Buffer.from(text, 'utf8')).toString('base64')}`,
    open: async (sealed) => {
      if (!sealed.startsWith('t:')) {
        throw new Error('cannot open')
      }
      return mask(Buffer.from(sealed.slice(2), 'base64')).toString('utf8')
    }
  }
}

export function newRig(sealer: Sealer = fakeSealer()) {
  const dataDir = mkdtempSync(join(tmpdir(), 'orca-accounts-test-'))
  const files = createLocalFiles({ dataDir, sealer, ownerOnly: false })
  const source = createDbSource({ files })
  return {
    dataDir,
    files,
    source,
    sealer,
    connection: createConnectionService({ files }),
    codebases: createAccountsCodebases({ source }),
    codebaseWrite: createAccountsCodebaseWrite({ source }),
    tabs: createCodebaseTabs({ source }),
    email: createAccountsEmail({ source }),
    emailWrite: createAccountsEmailWrite({ source }),
    platforms: createAccountsPlatforms({ source }),
    platformWrite: createAccountsPlatformWrite({ source }),
    databases: createAccountsDatabases({
      source,
      files,
      port: async () => (await files.loadConnection())?.port ?? 0
    })
  }
}

export { encryptPassword }
