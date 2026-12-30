// Copied from the T3 voice layer. Claude Haiku on the team subscription the CRM lends to the signed-in person
// (a token handed in by whoever starts the runner, see setToken), loopback only, no API key, no tools, no MCP.
// This computer's own Claude login is never used: the process gets its own empty Claude folder and the token in its environment only. Ours: a second request type (metadata.kind = "event") that asks for a spoken
// report of something that happened in the chat below, and a slightly larger system text.
import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'

export const MODEL = 'claude-haiku-5-5'
const KEEP =
  'SYSTEMROOT WINDIR PATH PATHEXT USERPROFILE HOME LOCALAPPDATA APPDATA TEMP TMP COMSPEC PROGRAMFILES PROGRAMDATA HOMEDRIVE HOMEPATH'.split(
    ' '
  )

/** The first Claude version checked to keep CLAUDE_CODE_OAUTH_TOKEN from its tools, hooks and MCP servers (Orca's rule for handing a token to a CLI). */
const FIRST_ISOLATED = [2, 1, 357]
const TOKEN_ENV = 'CLAUDE_CODE_OAUTH_TOKEN'
const NO_TOKEN = 'No Claude subscription is held for this talk.'
/** An error whose words are meant to be heard or read as they are (409), not a fault of the connector (502). */
class Plain extends Error {}

export const versionIsolated = (text) => {
  const found = /(\d+)\.(\d+)\.(\d+)/.exec(String(text))
  if (!found) {
    return false
  }
  const have = found.slice(1, 4).map(Number)
  for (let i = 0; i < 3; i += 1) {
    if (have[i] !== FIRST_ISOLATED[i]) {
      return have[i] > FIRST_ISOLATED[i]
    }
  }
  return true
}

// `program` and `programArgs` are for tests only: they stand in for the Claude program.
export async function startAdapter({ port, token, work, onLimit = () => {}, effort = () => undefined, program, programArgs = [] }) {
  mkdirSync(work, { recursive: true })
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => KEEP.includes(k.toUpperCase()))
  )
  Object.assign(env, {
    CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1',
    CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
    // An empty Claude folder of our own: nothing of this computer's login, settings or history is read.
    CLAUDE_CONFIG_DIR: path.join(work, 'claude-config')
  })
  delete env[TOKEN_ENV]
  const claude =
    program ??
    path.join(
      process.env.USERPROFILE ?? process.env.HOME,
      '.local/bin',
      process.platform === 'win32' ? 'claude.exe' : 'claude'
    )
  const timings = path.join(work, 'claude-timings.jsonl') // timings only, never words
  const note = (row) => {
    try {
      appendFileSync(timings, `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`)
    } catch {
      // The log is only for times; a folder that is gone is not worth failing a reply.
    }
  }
  let refused = ''
  // The token of the talk, in memory only. `stopped` is the plain message of a talk that may not go on.
  let lent = null
  let stopped = ''
  let isolated = null

  const claudeIsolated = () =>
    (isolated ??= new Promise((resolve) => {
      let out = ''
      const child = spawn(claude, [...programArgs, '--version'], {
        env,
        cwd: work,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      })
      child.stdout.on('data', (d) => {
        out += d
      })
      child.on('error', () => resolve(false))
      child.on('close', () => resolve(versionIsolated(out)))
    }))

  /** The newest token (or null: none is held); a new token also lifts a refusal that belonged to the old one. */
  function setToken(next, message = '') {
    lent = typeof next === 'string' && next ? next : null
    stopped = lent ? '' : message || NO_TOKEN
    if (lent) {
      refused = ''
    }
  }

  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')

  // Runs one locked-down turn and reports text as it arrives.
  function ask(system, prompt, signal, onText) {
    if (!lent) {
      return Promise.reject(new Plain(stopped || NO_TOKEN))
    }
    if (refused) {
      return Promise.reject(new Plain(refused))
    }
    const started = Date.now()
    return claudeIsolated().then((yes) => {
      if (!yes) {
        throw new Plain('This computer\'s Claude is too old to be given a subscription safely.')
      }
      return run()
    })
    function run() {
    return new Promise((resolve, reject) => {
      const child = spawn(
        claude,
        [
          ...programArgs,
          '-p',
          '--safe-mode',
          '--restricted',
          '--no-chrome',
          '--strict-mcp-config',
          '--no-session-persistence',
          '--disable-slash-commands',
          '--tools',
          '',
          '--setting-sources',
          '',
          '--permission-mode',
          'dontAsk',
          '--permission-prompts',
          'none',
          '--output-format',
          'stream-json',
          '--verbose',
          '--include-partial-messages',
          '--system-prompt-snapshot',
          'off',
          '--model',
          MODEL,
          '--effort',
          ['low', 'medium', 'high'].includes(effort()) ? effort() : 'low',
          '--system-prompt',
          system
        ],
        {
          // The token goes into this one process's environment: never a file, a log or a command line.
          env: { ...env, [TOKEN_ENV]: lent },
          cwd: work,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'ignore'],
          timeout: 45000,
          signal
        }
      )
      let rest = '',
        checked = false,
        sent = '',
        first = 0,
        final = null
      const fail = (message, plain = false) => {
        child.kill()
        reject(plain ? new Plain(message) : new Error(message))
      }
      child.stdout.on('data', (data) => {
        const lines = (rest + data).split('\n')
        rest = lines.pop()
        for (const line of lines) {
          if (!line.trim()) {
            continue
          }
          const e = JSON.parse(line)
          if (e.subtype === 'init') {
            if (
              e.model !== MODEL ||
              e.apiKeySource !== 'none' ||
              e.tools.length ||
              e.mcp_servers.length
            ) {
              return fail('Claude setup was not the locked-down one')
            }
            checked = true
          } else if (e.type === 'rate_limit_event') {
            const l = e.rate_limit_info
            if (l.isUsingOverage !== false || !l.status.startsWith('allowed')) {
              refused = 'The subscription allowance is used up'
              // The talk asks the CRM for another subscription; a new token lifts this refusal.
              onLimit(
                typeof l.resetsAt === 'number'
                  ? l.resetsAt < 1e12
                    ? l.resetsAt * 1000
                    : l.resetsAt
                  : undefined
              )
              return fail(refused, true)
            }
          } else if (
            e.type === 'stream_event' &&
            e.event.type === 'content_block_delta' &&
            e.event.delta.type === 'text_delta' &&
            checked
          ) {
            first ||= Date.now()
            sent += e.event.delta.text
            onText(e.event.delta.text)
          } else if (e.type === 'result') {
            final = e
          }
        }
      })
      child.on('error', reject)
      child.on('close', () => {
        if (final?.api_error_status === 403) {
          refused = 'Claude refused the request (HTTP 403)'
          note({ error: 403 })
          return reject(new Plain(refused))
        }
        if (!checked || !final || final.is_error || final.subtype !== 'success') {
          return reject(new Error('Claude did not answer'))
        }
        if (!sent && final.result) {
          sent = final.result
          onText(final.result)
        }
        note({ firstTextMs: first ? first - started : null, totalMs: Date.now() - started })
        resolve({ text: sent, usage: final.usage || {} })
      })
      child.stdin.end(prompt)
    })
    }
  }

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
      const system =
        messages
          .filter((m) => m.role === 'system' || m.role === 'developer')
          .map((m) => textOf(m.content))
          .join('\n\n')
          .slice(0, 24000) ||
        'You are a helpful voice assistant. Answer briefly in plain spoken language.'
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
      const chunk = (delta, finish = null, extra = {}) =>
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }], ...extra })}\n\n`
        )
      const usage = (u) => ({
        prompt_tokens: u.input_tokens || 0,
        completion_tokens: u.output_tokens || 0,
        total_tokens: (u.input_tokens || 0) + (u.output_tokens || 0)
      })
      try {
        if (!request.stream) {
          const answer = await ask(system, prompt, controller.signal, () => {})
          return reply(200, {
            id,
            object: 'chat.completion',
            created: Math.floor(Date.now() / 1000),
            model: MODEL,
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: answer.text },
                finish_reason: 'stop'
              }
            ],
            usage: usage(answer.usage)
          })
        }
        let open = false
        const begin = () => {
          if (open) {
            return
          }
          open = true
          res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
          chunk({ role: 'assistant', content: '' })
        }
        const answer = await ask(system, prompt, controller.signal, (text) => {
          begin()
          chunk({ content: text })
        })
        begin()
        chunk({}, 'stop')
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: MODEL, choices: [], usage: usage(answer.usage) })}\n\n`
        )
        res.end('data: [DONE]\n\n')
      } catch (error) {
        if (controller.signal.aborted) {
          return
        }
        note({ error: error.message })
        if (res.headersSent) {
          res.end()
        } else {
          reply(error instanceof Plain ? 409 : 502, { error: { message: error.message } })
        }
      }
    })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return { server, setToken }
}
