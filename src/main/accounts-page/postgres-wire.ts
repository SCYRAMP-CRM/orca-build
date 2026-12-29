// The pieces of the Postgres wire protocol shared by the client and its sign-in: message building and reading.
import type { Socket } from 'node:net'

const MAX_MESSAGE_BYTES = 8 * 1024 * 1024

export class PostgresReadError extends Error {
  /** A SQLSTATE, or a short word of our own. The server's message is never kept: it can name hosts. */
  constructor(readonly code: string) {
    super(`Postgres read failed (${code})`)
  }
}

export const isLoopback = (host: string): boolean =>
  host === 'localhost' || host === '::1' || /^127\.\d+\.\d+\.\d+$/.test(host)

export function int32(value: number): Buffer {
  const bytes = Buffer.alloc(4)
  bytes.writeInt32BE(value)
  return bytes
}

export function int16(value: number): Buffer {
  const bytes = Buffer.alloc(2)
  bytes.writeInt16BE(value)
  return bytes
}

export const cString = (text: string): Buffer => Buffer.from(`${text}\0`, 'utf8')

export function message(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts)
  return Buffer.concat([Buffer.from(type), int32(body.length + 4), body])
}

export type Reader = {
  bytes: (length: number) => Promise<Buffer>
  next: () => Promise<{ type: string; body: Buffer }>
}

export function reader(socket: Socket): Reader {
  let buffered = Buffer.alloc(0)
  let wake: (() => void) | null = null
  let failed: PostgresReadError | null = null
  const fail = (): void => {
    failed ??= new PostgresReadError('closed')
    wake?.()
  }
  socket.on('data', (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk])
    wake?.()
  })
  socket.on('error', fail)
  socket.on('close', fail)
  const bytes = async (length: number): Promise<Buffer> => {
    while (buffered.length < length) {
      if (failed) {
        throw failed
      }
      await new Promise<void>((resolve) => {
        wake = resolve
      })
      wake = null
    }
    const taken = buffered.subarray(0, length)
    buffered = buffered.subarray(length)
    return taken
  }
  return {
    bytes,
    next: async () => {
      const head = await bytes(5)
      const length = head.readInt32BE(1) - 4
      if (length < 0 || length > MAX_MESSAGE_BYTES) {
        throw new PostgresReadError('protocol')
      }
      return { type: String.fromCharCode(head[0]), body: await bytes(length) }
    }
  }
}

export function serverError(body: Buffer): PostgresReadError {
  const code = body
    .toString('utf8')
    .split('\0')
    .find((field) => field.startsWith('C'))
  return new PostgresReadError(code?.slice(1, 6) ?? 'error')
}
