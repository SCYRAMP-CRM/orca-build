import { createHash, createHmac, pbkdf2Sync } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ACCOUNTS_PAGE_SETTINGS_FILE } from './accounts-page-settings'
import { listAccounts, listAccountsDatabases, pingAccountsDatabase } from './accounts-page-service'

// A made-up stand-in for the database: it speaks the sign-in and query messages, nothing more.
const PASSWORD = 'made-up-password-for-tests'
const SALT = Buffer.from('made-up-salt')

type Behaviour = { auth?: 'scram' | 'cleartext' | 'bad-server-proof'; rows?: unknown[] }

const hmac = (key: Buffer, text: string): Buffer => createHmac('sha256', key).update(text).digest()

function message(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  const length = Buffer.alloc(4)
  length.writeInt32BE(body.length + 4)
  return Buffer.concat([Buffer.from(type), length, body])
}

function int32(value: number): Buffer {
  const bytes = Buffer.alloc(4)
  bytes.writeInt32BE(value)
  return bytes
}

const auth = (step: number, data = ''): Buffer => message('R', int32(step), Buffer.from(data))

const ready = message('Z', Buffer.from('I'))

function dataRow(text: string): Buffer {
  const count = Buffer.alloc(2)
  count.writeInt16BE(1)
  const value = Buffer.from(text)
  return message('D', count, int32(value.length), value)
}

function serve(socket: Socket, behaviour: Behaviour, seen: string[]): void {
  let started = false
  let clientFirst = ''
  let serverFirst = ''
  let buffered = Buffer.alloc(0)
  let sql = ''
  socket.on('error', () => undefined)
  socket.on('data', (chunk) => {
    buffered = Buffer.concat([buffered, chunk])
    for (;;) {
      if (!started) {
        if (buffered.length < 4 || buffered.length < buffered.readInt32BE(0)) {
          return
        }
        buffered = buffered.subarray(buffered.readInt32BE(0))
        started = true
        socket.write(behaviour.auth === 'cleartext' ? auth(3) : auth(10, 'SCRAM-SHA-256\0\0'))
        continue
      }
      if (buffered.length < 5 || buffered.length < buffered.readInt32BE(1) + 1) {
        return
      }
      const type = String.fromCharCode(buffered[0])
      const body = buffered.subarray(5, buffered.readInt32BE(1) + 1)
      buffered = buffered.subarray(body.length + 5)
      if (type === 'p' && !clientFirst) {
        clientFirst = body.toString().split('n,,')[1]
        const nonce = clientFirst.split('r=')[1]
        serverFirst = `r=${nonce}server,s=${SALT.toString('base64')},i=4096`
        socket.write(auth(11, serverFirst))
      } else if (type === 'p') {
        const [withoutProof, proof] = body.toString().split(',p=')
        const salted = pbkdf2Sync(PASSWORD, SALT, 4096, 32, 'sha256')
        const clientKey = hmac(salted, 'Client Key')
        const stored = createHash('sha256').update(clientKey).digest()
        const authMessage = `${clientFirst},${serverFirst},${withoutProof}`
        const signature = hmac(stored, authMessage)
        const expected = Buffer.from(clientKey.map((byte, i) => byte ^ signature[i]))
        if (expected.toString('base64') !== proof) {
          socket.write(message('E', Buffer.from('SFATAL\0C28P01\0Mbad password for host\0\0')))
          continue
        }
        const serverProof =
          behaviour.auth === 'bad-server-proof'
            ? Buffer.alloc(32)
            : hmac(hmac(salted, 'Server Key'), authMessage)
        socket.write(
          Buffer.concat([auth(12, `v=${serverProof.toString('base64')}`), auth(0), ready])
        )
      } else if (type === 'P') {
        sql = body.toString().split('\0')[1]
        seen.push(sql)
      } else if (type === 'S') {
        const rows = sql.includes('from sad.account_email e') ? (behaviour.rows ?? []) : []
        socket.write(
          Buffer.concat([
            message('1'),
            message('2'),
            ...rows.map((row) => dataRow(JSON.stringify(row))),
            message('C', Buffer.from('SELECT\0')),
            ready
          ])
        )
      }
    }
  })
}

let dir: string
let server: Server
let behaviour: Behaviour
let seen: string[]

async function setUp(password = PASSWORD): Promise<void> {
  const port = (server.address() as { port: number }).port
  const connectionFile = join(dir, 'connection.json')
  const passwordFile = join(dir, 'connection.pass')
  await writeFile(
    connectionFile,
    `\uFEFF${JSON.stringify({ host: '127.0.0.1', port, database: 'records', user: 'sad_app', schema: 'sad' })}`
  )
  await writeFile(passwordFile, `${password}\r\n`)
  await writeFile(
    join(dir, ACCOUNTS_PAGE_SETTINGS_FILE),
    JSON.stringify({ connectionFile, passwordFile, personId: 'made-up-person' })
  )
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'accounts-page-'))
  behaviour = {}
  seen = []
  server = createServer((socket) => serve(socket, behaviour, seen))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(async () => {
  server.close()
  await rm(dir, { recursive: true, force: true })
  vi.restoreAllMocks()
})

describe('accounts page', () => {
  it('says it is not set up without a settings file', async () => {
    expect(await listAccounts(dir, 'email')).toEqual({ connected: false, problem: 'not-set-up' })
    expect(await listAccountsDatabases(dir)).toEqual({ databases: [], pings: [] })
    expect(await pingAccountsDatabase(dir, 'records')).toBeNull()
  })

  it('refuses an administrator login named in the connection file', async () => {
    await setUp()
    await writeFile(
      join(dir, 'connection.json'),
      JSON.stringify({
        host: '127.0.0.1',
        port: 1,
        database: 'records',
        user: 'postgres',
        schema: 'sad'
      })
    )
    expect(await listAccounts(dir, 'email')).toEqual({ connected: false, problem: 'not-set-up' })
  })

  it('reads inside a read-only transaction and passes on only the listed fields', async () => {
    await setUp()
    behaviour.rows = [
      {
        id: 'row-1',
        address: 'someone@example.test',
        description: 'the password is Hunter22!',
        has_password: true,
        password_enc: 'sealed-bytes',
        used_for: ['Example'],
        disabled: false
      }
    ]
    const answer = await listAccounts(dir, 'email')
    expect(answer).toMatchObject({
      connected: true,
      rows: [
        {
          address: 'someone@example.test',
          note: null,
          noteHidden: true,
          hasPassword: true,
          usedFor: ['Example']
        }
      ]
    })
    expect(JSON.stringify(answer)).not.toMatch(/Hunter22|sealed-bytes/)
    expect(seen[0]).toBe('begin transaction read only')
    expect(seen[1]).toContain("set_config('app.person_id', $1, true)")
    expect(seen.at(-1)).toBe('commit')
    expect(seen.join('\n')).not.toMatch(/password_enc|password_mac|\b(insert|update|delete)\b/i)
  })

  it('reports a wrong password as a login problem, without the server message', async () => {
    await setUp('not-the-password')
    expect(await listAccounts(dir, 'email')).toEqual({ connected: false, problem: 'login' })
    expect(vi.mocked(console.warn).mock.calls.join(' ')).not.toContain('host')
  })

  it.each(['cleartext', 'bad-server-proof'] as const)('will not sign in on %s', async (kind) => {
    await setUp()
    behaviour.auth = kind
    expect(await listAccounts(dir, 'email')).toEqual({ connected: false, problem: 'login' })
    expect(seen).toEqual([])
  })

  it('pings the records database and remembers the result', async () => {
    await setUp()
    expect(await pingAccountsDatabase(dir, 'records')).toMatchObject({ up: true, problem: null })
    expect((await listAccountsDatabases(dir)).pings).toHaveLength(1)
    server.close()
    expect(await pingAccountsDatabase(dir, 'records')).toMatchObject({
      up: false,
      problem: 'unreachable'
    })
  })
})
