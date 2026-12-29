// The owner's connection to the records database, its first-use checks and the key. The owner is the only caller: every method
// starts by refusing anyone else. Connecting only READS: it looks for the tables, counts what the asking person can see and tries the
// key on one existing sealed value. Nothing is created, changed or dropped in that database, and no new key is ever made here.
import { randomBytes } from 'node:crypto'
import { withPostgres, type PostgresSession } from '../accounts-page/postgres-read-client'
import type {
  ConnectionForm,
  ConnectionProblem,
  ConnectionSummary,
  ConnectionTestAnswer,
  KeyBackupAnswer,
  OwnerState,
  PingAnswer
} from '../../shared/accounts-page/accounts-connection-types'
import { loginOf } from '../accounts-projects/db'
import { AccountsHttpError, invalid } from '../accounts-projects/errors'
import type { LocalFiles } from '../accounts-projects/local-files'
import { decryptPassword, parseKey } from './crypto-v1'
import { makeKeyBackup, openKeyBackup } from './key-backup'
import { PERSON } from './db-source'
import { reasonOf } from './words'
import { txOver } from './sql-facade'

export type Actor = { role: 'owner'; userId: string; displayName: string } | null

const HOST = /^[A-Za-z0-9.-]{1,253}$|^[0-9A-Fa-f:]{2,45}$/

function validate(raw: unknown): ConnectionForm {
  const form = raw as Partial<ConnectionForm> | null
  if (!form || typeof form !== 'object') {
    throw invalid('Fill in the form.')
  }
  const text = (value: unknown, field: string, max: number): string => {
    if (
      typeof value !== 'string' ||
      value.length < 1 ||
      value.length > max ||
      [...value].some((c) => c.charCodeAt(0) < 32)
    ) {
      throw invalid('This field is needed.', field)
    }
    return value
  }
  const host = text(form.host, 'host', 253).trim()
  if (!HOST.test(host)) {
    throw invalid(
      'The address looks wrong. Use the name or number only, without http:// or a port.',
      'host'
    )
  }
  const port = Number(form.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw invalid('The port must be a number from 1 to 65535.', 'port')
  }
  const out: ConnectionForm = {
    host,
    port,
    database: text(form.database, 'database', 63).trim(),
    user: text(form.user, 'user', 63).trim(),
    password: text(form.password, 'password', 512)
  }
  if (typeof form.caPem === 'string' && form.caPem.trim() !== '') {
    const caPem = form.caPem.trim()
    if (
      caPem.length > 20_000 ||
      !/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(caPem)
    ) {
      throw invalid(
        'That is not a certificate file (it should start with -----BEGIN CERTIFICATE-----).',
        'caPem'
      )
    }
    out.caPem = caPem
  }
  if (typeof form.personId === 'string' && form.personId.trim() !== '') {
    if (!PERSON.test(form.personId.trim())) {
      throw invalid('That is not a valid id.', 'personId')
    }
    out.personId = form.personId.trim()
  }
  if (typeof form.keyText === 'string' && form.keyText.trim() !== '') {
    if (!parseKey(form.keyText)) {
      throw invalid('That is not a key file. It should be one line of 44 characters.', 'keyText')
    }
    out.keyText = form.keyText
  }
  return out
}

export type Check =
  | { kind: 'ready'; codebases: number }
  | { kind: 'tables-missing' }
  | { kind: 'key-missing' }
  | { kind: 'key-mismatch' }

/** Reads only. Looks at the tables, counts what `person` sees, and tries `key` on one existing sealed value. */
async function check(session: PostgresSession, person: string, key: Buffer | null): Promise<Check> {
  const tx = txOver(session)
  await tx`select set_config('app.person_id', ${person}, true)`
  const there =
    await tx`select to_regclass('sad.account_codebase') as t, to_regclass('sad.account_env_var') as e`
  if (there[0]?.t == null || there[0]?.e == null) {
    return { kind: 'tables-missing' }
  }
  const count = await tx`select count(*) as n from sad.account_codebase`
  // One sealed value of any kind that the person may see: if there is one, the key must open it.
  const samples = [
    ...(await tx`select value_sealed as v from sad.account_env_var where deleted_at is null limit 1`),
    ...(await tx`select password_enc as v from sad.account_platform where password_enc is not null limit 1`.catch(
      () => []
    ))
  ]
  const sample = samples.map((row) => String(row.v ?? '')).find((v) => v.startsWith('v1:'))
  if (!key) {
    return { kind: 'key-missing' }
  }
  if (sample) {
    try {
      decryptPassword(key, sample)
    } catch {
      return { kind: 'key-mismatch' }
    }
  }
  return { kind: 'ready', codebases: Number(count[0]?.n ?? 0) }
}

export type ConnectionServiceOptions = { files: LocalFiles; now?: () => Date }

export function createConnectionService(options: ConnectionServiceOptions) {
  const { files } = options
  const now = options.now ?? (() => new Date())
  // Each kind of try is slowed down on its own, so a page that was taken over cannot be used to guess logins or passphrases.
  const tries = new Map<string, number[]>()
  const limit = (kind = 'connect', max = 12): void => {
    const list = tries.get(kind) ?? []
    const cutoff = now().getTime() - 60_000
    while (list.length > 0 && list[0] < cutoff) {
      list.shift()
    }
    if (list.length >= max) {
      throw new AccountsHttpError('rate_limited')
    }
    list.push(now().getTime())
    tries.set(kind, list)
  }
  const requireOwner = (actor: Actor): { userId: string } => {
    if (!actor) {
      throw new AccountsHttpError('sign_in_required')
    }
    if (actor.role !== 'owner') {
      throw new AccountsHttpError('not_allowed')
    }
    return actor
  }

  async function run(
    form: ConnectionForm,
    person: string,
    key: Buffer | null
  ): Promise<Check | { problem: ConnectionProblem }> {
    try {
      return await withPostgres(loginOf(form), { readOnly: true }, (session) =>
        check(session, person, key)
      )
    } catch (error) {
      const { reason, certificate } = reasonOf(error)
      return {
        problem: certificate
          ? 'certificate'
          : reason === 'login'
            ? 'login_refused'
            : reason === 'unreachable'
              ? 'unreachable'
              : 'unavailable'
      }
    }
  }

  const stateOf = (result: Check | { problem: ConnectionProblem }, typed: boolean): OwnerState =>
    'problem' in result
      ? { state: 'connection-problem', problem: result.problem }
      : result.kind === 'ready'
        ? { state: 'ready', codebases: result.codebases, personIdTyped: typed }
        : { state: result.kind }

  // The page asks for the state every minute: it is answered from a few seconds ago unless something changed since.
  const remembered = new Map<string, { at: number; state: OwnerState }>()
  const STATE_TTL_MS = 8000

  async function ownerState(actor: Actor): Promise<OwnerState> {
    const owner = requireOwner(actor)
    const known = remembered.get(owner.userId)
    if (known && now().getTime() - known.at < STATE_TTL_MS) {
      return known.state
    }
    const state = await freshState(owner)
    remembered.set(owner.userId, { at: now().getTime(), state })
    return state
  }

  async function freshState(owner: { userId: string }): Promise<OwnerState> {
    const form = await files.loadConnection()
    if (!form) {
      return files.connectionSummary().saved
        ? { state: 'connection-problem', problem: 'unavailable' }
        : { state: 'no-connection' }
    }
    return stateOf(
      await run(form, form.personId ?? owner.userId, await files.loadKey()),
      Boolean(form.personId)
    )
  }

  return {
    ownerState,
    connectionSummary(actor: Actor): ConnectionSummary {
      requireOwner(actor)
      return files.connectionSummary()
    },
    async testConnection(actor: Actor, raw: unknown): Promise<ConnectionTestAnswer> {
      const owner = requireOwner(actor)
      limit()
      const form = validate(raw)
      const result = await run(form, form.personId ?? owner.userId, null)
      return 'problem' in result ? { ok: false, problem: result.problem } : { ok: true }
    },
    /** Saves only when the tables are there and the key opens what is already sealed. Otherwise nothing is saved. */
    async saveConnection(actor: Actor, raw: unknown): Promise<OwnerState> {
      const owner = requireOwner(actor)
      limit()
      const form = validate(raw)
      const key = form.keyText ? parseKey(form.keyText) : await files.loadKey()
      const result = await run(form, form.personId ?? owner.userId, key)
      if ('problem' in result) {
        throw new AccountsHttpError(
          result.problem === 'unavailable' ? 'unavailable' : result.problem
        )
      }
      if (result.kind !== 'ready') {
        return stateOf(result, Boolean(form.personId))
      }
      files.ensureFolder()
      remembered.clear()
      await files.saveConnection(form)
      if (key && form.keyText) {
        await files.saveKey(key)
      }
      return stateOf(result, Boolean(form.personId))
    },
    async ping(actor: Actor): Promise<PingAnswer> {
      const owner = requireOwner(actor)
      limit()
      const form = await files.loadConnection()
      if (!form) {
        throw new AccountsHttpError('not_connected')
      }
      const started = now().getTime()
      const result = await run(form, form.personId ?? owner.userId, null)
      return 'problem' in result
        ? { ok: false, problem: result.problem }
        : { ok: true, ms: Math.max(0, now().getTime() - started) }
    },
    async forgetConnection(actor: Actor): Promise<OwnerState> {
      requireOwner(actor)
      remembered.clear()
      files.forgetConnection()
      return { state: 'no-connection' }
    },
    /** A key file chosen later (a new computer). Kept only if it opens the values that are already in the database. */
    async loadKey(actor: Actor, body: unknown): Promise<OwnerState> {
      const owner = requireOwner(actor)
      limit()
      const form = await files.loadConnection()
      if (!form) {
        throw new AccountsHttpError('not_connected')
      }
      const given = (body ?? {}) as {
        keyText?: unknown
        backupFile?: unknown
        passphrase?: unknown
      }
      // Either the original key file (one line), or a backup made by this page with its passphrase.
      const key =
        typeof given.backupFile === 'string'
          ? await openKeyBackup(
              given.backupFile,
              typeof given.passphrase === 'string' ? given.passphrase : ''
            )
          : typeof given.keyText === 'string'
            ? parseKey(given.keyText)
            : null
      if (!key) {
        throw invalid('That is not a key file. It should be one line of 44 characters.', 'keyText')
      }
      const result = await run(form, form.personId ?? owner.userId, key)
      if (!('problem' in result) && result.kind === 'ready') {
        remembered.clear()
        files.ensureFolder()
        await files.saveKey(key)
      }
      return stateOf(result, Boolean(form.personId))
    },
    /** The key sealed by a passphrase of the owner's own, as a file to keep elsewhere. The passphrase is never kept. */
    async keyBackup(actor: Actor, body: unknown): Promise<KeyBackupAnswer> {
      requireOwner(actor)
      limit('backup', 6)
      const key = await files.loadKey()
      if (!key) {
        throw new AccountsHttpError('key_missing')
      }
      const passphrase = (body as { passphrase?: unknown } | null)?.passphrase
      const file = await makeKeyBackup(key, typeof passphrase === 'string' ? passphrase : '')
      return {
        fileName: `orca-accounts-key-backup-${now().toISOString().slice(0, 10)}-${randomBytes(2).toString('hex')}.json`,
        file
      }
    }
  }
}

export type ConnectionService = ReturnType<typeof createConnectionService>
