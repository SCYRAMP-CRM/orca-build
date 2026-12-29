// SCRAM-SHA-256 sign-in (RFC 7677): the password is never sent, and the server must prove it knows it too.
import { createHash, createHmac, pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Socket } from 'node:net'
import { promisify } from 'node:util'
import type { AccountsDatabaseLogin } from './accounts-page-settings'
import {
  cString,
  int32,
  isLoopback,
  message,
  PostgresReadError,
  serverError,
  type Reader
} from './postgres-wire'

const derive = promisify(pbkdf2)

const hmac = (key: Buffer, text: string): Buffer => createHmac('sha256', key).update(text).digest()

/** SCRAM-SHA-256 (RFC 7677). Returns once the server has also proved it knows the password. */
export async function signIn(
  socket: Socket,
  read: Reader,
  login: AccountsDatabaseLogin
): Promise<void> {
  const nonce = randomBytes(18).toString('base64')
  const clientFirst = `n=*,r=${nonce}`
  let expectedProof: Buffer | null = null
  let serverProved = false
  let authMessage = ''
  let salted: Buffer | null = null
  for (;;) {
    const { type, body } = await read.next()
    if (type === 'E') {
      throw serverError(body)
    }
    if (type !== 'R') {
      throw new PostgresReadError('protocol')
    }
    const step = body.readInt32BE(0)
    const data = body.subarray(4)
    if (step === 10 && data.toString('utf8').split('\0').includes('SCRAM-SHA-256')) {
      const first = Buffer.from(`n,,${clientFirst}`)
      socket.write(message('p', cString('SCRAM-SHA-256'), int32(first.length), first))
    } else if (step === 11) {
      const serverFirst = data.toString('utf8')
      const fields = new Map(serverFirst.split(',').map((f) => [f.slice(0, 1), f.slice(2)]))
      const serverNonce = fields.get('r') ?? ''
      const iterations = Number(fields.get('i'))
      if (
        !serverNonce.startsWith(nonce) ||
        !Number.isInteger(iterations) ||
        iterations < 1 ||
        iterations > 1_000_000
      ) {
        throw new PostgresReadError('auth')
      }
      const salt = Buffer.from(fields.get('s') ?? '', 'base64')
      salted = await derive(login.password.normalize('NFKC'), salt, iterations, 32, 'sha256')
      const clientKey = hmac(salted, 'Client Key')
      const storedKey = createHash('sha256').update(clientKey).digest()
      const withoutProof = `c=biws,r=${serverNonce}`
      authMessage = `${clientFirst},${serverFirst},${withoutProof}`
      const signature = hmac(storedKey, authMessage)
      const proof = Buffer.from(clientKey.map((byte, i) => byte ^ signature[i]))
      expectedProof = hmac(hmac(salted, 'Server Key'), authMessage)
      socket.write(message('p', Buffer.from(`${withoutProof},p=${proof.toString('base64')}`)))
    } else if (step === 12 && expectedProof) {
      const given = Buffer.from(data.toString('utf8').replace(/^v=/, ''), 'base64')
      if (given.length !== expectedProof.length || !timingSafeEqual(given, expectedProof)) {
        throw new PostgresReadError('auth')
      }
      serverProved = true
    } else if (step === 0 && (serverProved || (isLoopback(login.host) && !login.requireScram))) {
      return
    } else {
      // A clear-text or MD5 request is refused: answering it would hand the password over.
      throw new PostgresReadError('auth')
    }
  }
}
