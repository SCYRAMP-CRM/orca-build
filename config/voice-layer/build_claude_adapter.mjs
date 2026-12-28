// The voice's reply connector when Orca itself lends the Claude subscription (runner.mjs --claude-from-orca). Same loopback,
// bearer-token, OpenAI-style face as haiku_adapter.mjs, but it holds no Claude token and starts no Claude process: it asks the Orca
// server on this computer, over the server's own socket, to run each reply (voiceClaude.* methods) and reads the words back.
// The signed-in owner's subscription is borrowed, renewed and handed back by Orca's own lease code; nothing here can see the token.
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createConnection } from 'node:net'
import path from 'node:path'

const REPLY_LIMIT = 4 * 1024 * 1024
const MODEL = 'claude-haiku-5-5'

/** One call to the Orca server on this computer, as the orca command line makes it. */
export function createOrcaCaller({ userData, timeoutMs = 25_000 }) {
  return async function call(method, params, signal) {
    const metadata = JSON.parse(await readFile(path.join(userData, 'orca-runtime.json'), 'utf8'))
    const transport = (metadata.transports ?? [metadata.transport]).find(
      (entry) => entry?.kind === 'named-pipe' || entry?.kind === 'unix'
    )
    if (!transport) {
      throw new Error('no local transport')
    }
    const id = randomUUID()
    return new Promise((resolve, reject) => {
      const socket = createConnection(transport.endpoint)
      let buffer = ''
      const fail = (reason) => {
        socket.destroy()
        reject(new Error(`${method}: ${reason}`))
      }
      signal?.addEventListener('abort', () => fail('cancelled'), { once: true })
      socket.setTimeout(timeoutMs, () => fail('timed out'))
      socket.setEncoding('utf8')
      socket.on('error', (error) => fail(error.code ?? 'socket error'))
      socket.on('close', () => reject(new Error(`${method}: closed without a reply`)))
      socket.on('connect', () =>
        socket.write(
          `${JSON.stringify({ id, authToken: metadata.authToken, method, ...(params ? { params } : {}) })}\n`
        )
      )
      socket.on('data', (chunk) => {
        buffer += chunk
        for (let end = buffer.indexOf('\n'); end !== -1; end = buffer.indexOf('\n')) {
          const line = buffer.slice(0, end)
          buffer = buffer.slice(end + 1)
          let reply
          try {
            reply = JSON.parse(line)
          } catch {
            return fail('unreadable reply')
          }
          if (reply.id === id) {
            socket.end()
            return reply.ok
              ? resolve(reply.result)
              : reject(new Error(`${method}: ${reply.error?.code ?? 'refused'}`))
          }
        }
        if (buffer.length > REPLY_LIMIT) {
          fail('reply too large')
        }
      })
    })
  }
}

/** An answer meant to be heard as it is (409), not a fault of this connector (502). */
class Plain extends Error {}

export async function startAdapter({
  port,
  token,
  work,
  userData,
  call = createOrcaCaller({ userData }),
  // Whether a call is going on (the call server's own health); the talk is handed back a little after it ends.
  callOn = async () => true,
  askMs = 4000,
  endAfterMs = 20_000
}) {
  let talkId = null
  let stopped = ''
  let lastCall = Date.now()
  let starting = null

  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')

  const systemOf = (messages) =>
    messages
      .filter((m) => m.role === 'system' || m.role === 'developer')
      .map((m) => textOf(m.content))
      .join('\n\n')
      .slice(0, 24000) ||
    'You are a helpful voice assistant. Answer briefly in plain spoken language.'

  // A reply prepared while the person is still speaking: Orca has started the Claude process and holds it until the words come.
  let held = null
  const HELD_MS = 15_000
  const heldFor = (system) =>
    held && held.system === system && Date.now() - held.at < HELD_MS ? held : null

  /** Starts (or keeps) the held reply for this system text. Never throws: a failed preparation just means no head start. */
  async function prepare(system) {
    if (heldFor(system)) {
      return true
    }
    held = null
    try {
      const talk = await ensureTalk()
      const asked = await call('voiceClaude.ask', { talkId: talk, system })
      if (asked.refused) {
        return false
      }
      held = { system, talk, replyId: asked.replyId, at: Date.now() }
      return true
    } catch {
      return false
    }
  }

  async function endTalk() {
    const id = talkId
    talkId = null
    if (id) {
      await call('voiceClaude.end', { talkId: id }).catch(() => {})
    }
  }

  /** A talk, started when the first reply of a call is wanted; a refused start is said in plain words. */
  async function ensureTalk() {
    if (talkId) {
      return talkId
    }
    starting ??= call('voiceClaude.start', {})
      .then((started) => {
        if (!started.ok) {
          throw new Plain(started.message)
        }
        talkId = started.talkId
        stopped = ''
        return talkId
      })
      .finally(() => {
        starting = null
      })
    return starting
  }

  // Keeps the talk alive (the server hands a talk back when nobody asks about it), learns of a stop, and ends the talk after the call.
  const watch = setInterval(async () => {
    if (!talkId) {
      return
    }
    try {
      if (await callOn()) {
        lastCall = Date.now()
      } else if (Date.now() - lastCall > endAfterMs) {
        return void (await endTalk())
      }
      const status = await call('voiceClaude.status', { talkId })
      if (status.state !== 'active') {
        stopped = status.message
        talkId = null
      }
    } catch {
      // Orca did not answer: try again at the next beat; the server hands the talk back if this goes on.
    }
  }, askMs)
  watch.unref?.()

  const server = createServer((req, res) => {
    const reply = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (
      req.headers.host !== `127.0.0.1:${port}` ||
      req.headers.authorization !== `Bearer ${token}`
    ) {
      return reply(403, { error: { message: 'forbidden' } })
    }
    if (req.method === 'GET' && req.url === '/v1/models') {
      return reply(200, { object: 'list', data: [{ id: MODEL, object: 'model' }] })
    }
    if (req.method === 'POST' && req.url === '/v1/prepare') {
      let text = ''
      req.on('data', (d) => {
        text += d
        if (text.length > 400000) {
          req.destroy()
        }
      })
      req.on('end', async () => {
        let messages = []
        try {
          messages = JSON.parse(text).messages || []
        } catch {
          return reply(400, { error: { message: 'bad json' } })
        }
        reply(200, { ok: await prepare(systemOf(messages)) })
      })
      return
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return reply(404, { error: { message: 'not found' } })
    }
    let body = ''
    req.on('data', (d) => {
      body += d
      if (body.length > 400000) {
        req.destroy()
      }
    })
    req.on('end', async () => {
      const controller = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) {
          controller.abort()
        }
      }) // interrupted by new speech
      let request
      try {
        request = JSON.parse(body)
      } catch {
        return reply(400, { error: { message: 'bad json' } })
      }
      const messages = request.messages || []
      const system = systemOf(messages)
      const turns = messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-20)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${textOf(m.content)}`)
        .join('\n')
      const closing =
        request.metadata?.kind === 'event'
          ? 'Reply with only the one or two spoken sentences that report what happened. No instruction lines.'
          : 'Reply with only your next spoken answer to the last user message.'
      const prompt = `Conversation so far:\n${turns}\n\n${closing}`.slice(-20000)
      const id = `chatcmpl-${Date.now()}`
      const chunk = (delta, finish = null) =>
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
        )
      let replyId = null
      let talk = null
      try {
        lastCall = Date.now()
        talk = await ensureTalk()
        const ready = heldFor(system)
        held = null
        let asked =
          ready && ready.talk === talk
            ? await call('voiceClaude.ask', { talkId: talk, replyId: ready.replyId, prompt }).catch(
                () => null
              )
            : null
        if (!asked || asked.refused) {
          // Nothing was prepared, or its time ran out: the ordinary way.
          asked = await call('voiceClaude.ask', { talkId: talk, system, prompt })
        }
        if (asked.refused) {
          stopped = asked.refused
          talkId = null
          throw new Plain(asked.refused)
        }
        replyId = asked.replyId
        let text = ''
        let after = 0
        let open = false
        const begin = () => {
          if (open) {
            return
          }
          open = true
          if (request.stream) {
            res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
            chunk({ role: 'assistant', content: '' })
          }
        }
        for (;;) {
          const part = await call(
            'voiceClaude.read',
            { talkId: talk, replyId, after },
            controller.signal
          )
          if (part.text) {
            begin()
            text += part.text
            if (request.stream) {
              chunk({ content: part.text })
            }
          }
          after = part.next
          if (part.error) {
            if (part.error.plain) {
              stopped = part.error.message
              if (open && request.stream) {
                // Words already went out: the rest is the reason, said as it is.
                chunk({ content: ` ${part.error.message}` })
                chunk({}, 'stop')
                return void res.end('data: [DONE]\n\n')
              }
              throw new Plain(part.error.message)
            }
            throw new Error(part.error.message)
          }
          if (part.done) {
            break
          }
        }
        if (!request.stream) {
          return reply(200, {
            id,
            object: 'chat.completion',
            created: Math.floor(Date.now() / 1000),
            model: MODEL,
            choices: [
              { index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }
            ],
            usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
          })
        }
        begin()
        chunk({}, 'stop')
        res.end('data: [DONE]\n\n')
      } catch (error) {
        if (controller.signal.aborted) {
          if (talk && replyId) {
            void call('voiceClaude.cancel', { talkId: talk, replyId }).catch(() => {})
          }
          return
        }
        if (res.headersSent) {
          res.end()
        } else {
          reply(error instanceof Plain ? 409 : 502, { error: { message: error.message } })
        }
      }
    })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return {
    server,
    // The runner hands tokens to the Claude-on-this-computer connector only; this one never holds one.
    setToken: () => {},
    end: async () => {
      clearInterval(watch)
      await endTalk()
    }
  }
}
