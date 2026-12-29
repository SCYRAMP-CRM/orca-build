import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { KnowledgeErrorCode, KnowledgeReply } from '../shared/knowledge/knowledge-types.ts'
import type { Caller } from './core.ts'
import { Engine, ownerCaller, tokenFile, workerCaller } from './engine.ts'
import { KnowledgeFault, badRequest, forbidden } from './fault.ts'

const MOST_BODY = 80 * 1024 * 1024
const STATUS: Record<KnowledgeErrorCode, number> = {
  bad_request: 400,
  forbidden: 403,
  not_found: 404,
  loop: 409,
  conflict: 409,
  not_ready: 503
}
const PERSON = /^crm:[A-Za-z0-9_-]{1,80}$/

export type Running = { port: number; engine: Engine; close: () => Promise<void> }

/** Loopback only. The key says which program calls; the Orca server also says for which person. */
export async function serve(folder: string, port: number, kit?: string): Promise<Running> {
  mkdirSync(folder, { recursive: true })
  const keys = { owner: tokenFile(folder, 'owner'), worker: tokenFile(folder, 'worker') }
  const server = createServer((request, response) => void answer(request, response))
  // Longer than any client keeps a line, so a call never meets a line that is just being closed.
  server.keepAliveTimeout = 120_000
  await new Promise<void>((done, fail) => {
    server.once('error', fail)
    server.listen(port, '127.0.0.1', done)
  })
  // Opened only once the port is ours, so two engines never write one tree.
  const engine = new Engine(folder, kit)
  const bound = (server.address() as { port: number }).port
  const file = join(folder, 'engine.json')
  writeFileSync(`${file}.part`, JSON.stringify({ port: bound, pid: process.pid }))
  renameSync(`${file}.part`, file)

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      if (request.headers.origin !== undefined) {
        throw forbidden()
      }
      const caller = callerOf(request, keys)
      const path = /^\/v1\/([a-zA-Z.]{1,60})$/.exec(request.url ?? '')
      if (request.method !== 'POST' || !path) {
        throw badRequest('There is no such call.')
      }
      const params = await bodyOf(request)
      send(response, 200, { ok: true, data: await engine.call(caller, path[1]!, params) })
    } catch (error) {
      if (error instanceof KnowledgeFault) {
        const { code, message } = error
        send(response, STATUS[code], { ok: false, error: { code, message } })
        return
      }
      console.error(error instanceof Error ? error.stack : error)
      const message = 'Something went wrong in the engine. Nothing was changed.'
      send(response, 500, { ok: false, error: { code: 'not_ready', message } })
    }
  }

  return { port: bound, engine, close: () => close(server, engine) }
}

const close = (server: Server, engine: Engine): Promise<void> =>
  new Promise((done) => {
    server.closeAllConnections()
    server.close(() => {
      engine.stop()
      done()
    })
  })

function callerOf(request: IncomingMessage, keys: { owner: string; worker: string }): Caller {
  const given = (request.headers.authorization ?? '').replace(/^Bearer /, '')
  if (same(given, keys.worker)) {
    return workerCaller
  }
  if (!same(given, keys.owner)) {
    throw forbidden()
  }
  const how = request.headers['x-knowledge-how'] === 'bot' ? 'bot' : 'screen'
  const who = request.headers['x-knowledge-who']
  if (who === undefined || who === 'owner') {
    return ownerCaller(how)
  }
  if (typeof who !== 'string' || !PERSON.test(who)) {
    throw forbidden()
  }
  return { who, how }
}

const same = (a: string, b: string): boolean =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of request) {
    size += part.length
    if (size > MOST_BODY) {
      throw badRequest('This is too large.')
    }
    parts.push(part)
  }
  try {
    return size === 0 ? {} : JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    throw badRequest('This is not JSON.')
  }
}

function send(response: ServerResponse, status: number, reply: KnowledgeReply): void {
  if (response.destroyed) {
    return
  }
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(reply))
}
