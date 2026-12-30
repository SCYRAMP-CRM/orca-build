// Copied from hf-speech-to-speech-trials\bench\codex_adapter.mjs for the T3 voice layer. Ours: the same two request
// types as haiku_adapter.mjs (a reply that may end with instruction lines, or a spoken report) and a larger system text.
// The second reply choice: same loopback "chat-completions" door as the Haiku adapter, answered by
// Codex on the signed-in ChatGPT subscription. No API key, no tools, no files: a read-only,
// throwaway thread in an empty folder, with the user's own Codex settings left out.
// Codex prints a reply only when it is whole, so the pipeline gets it in one piece.
import { spawn } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'

export const MODEL = 'codex-gpt-6.1-terra-low'
const CODEX_MODEL = 'gpt-6.1-terra'
const KEEP =
  'SYSTEMROOT WINDIR PATH PATHEXT USERPROFILE HOME LOCALAPPDATA APPDATA TEMP TMP COMSPEC PROGRAMFILES PROGRAMDATA HOMEDRIVE HOMEPATH'.split(
    ' '
  )

export async function startAdapter({ port, token, work }) {
  mkdirSync(work, { recursive: true })
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => KEEP.includes(k.toUpperCase()))
  )
  const codex = path.join(
    process.env.APPDATA,
    'npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe'
  )
  const timings = path.join(work, 'codex-timings.jsonl') // timings only, never words
  const note = (row) =>
    appendFileSync(timings, `${JSON.stringify({ at: new Date().toISOString(), ...row })}\n`)
  let refused = ''

  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')

  function ask(prompt, signal) {
    if (refused) {
      return Promise.reject(new Error(refused))
    }
    const started = Date.now()
    return new Promise((resolve, reject) => {
      const child = spawn(
        codex,
        [
          'exec',
          '--ephemeral',
          '--ignore-user-config',
          '--ignore-rules',
          '--skip-git-repo-check',
          '-s',
          'read-only',
          '-C',
          work,
          '-m',
          CODEX_MODEL,
          '-c',
          'model_reasoning_effort=low',
          '--json',
          '-'
        ],
        {
          env,
          cwd: work,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'ignore'],
          timeout: 60000,
          signal
        }
      )
      let rest = '',
        text = '',
        usage = {},
        failed = ''
      child.stdout.on('data', (data) => {
        const lines = (rest + data).split('\n')
        rest = lines.pop()
        for (const line of lines) {
          if (!line.startsWith('{')) {
            continue
          }
          const e = JSON.parse(line)
          if (e.type === 'item.completed' && e.item?.type === 'agent_message') {
            text += (text ? ' ' : '') + e.item.text
          } else if (e.type === 'turn.completed') {
            usage = e.usage || {}
          } else if (e.type === 'turn.failed' || e.type === 'error') {
            failed = e.error?.message || e.message || 'Codex failed'
          }
        }
      })
      child.on('error', reject)
      child.on('close', () => {
        if (/usage limit|rate limit|quota/i.test(failed)) {
          refused = 'The subscription allowance is used up'
          return reject(new Error(refused))
        }
        if (!text) {
          return reject(new Error(failed ? 'Codex did not answer' : 'Codex gave no reply'))
        }
        note({ firstTextMs: Date.now() - started, totalMs: Date.now() - started })
        resolve({
          text: text.trim(),
          usage: { input_tokens: usage.input_tokens, output_tokens: usage.output_tokens }
        })
      })
      child.stdin.end(prompt)
    })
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
      })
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
      // Instruction lines are part of the reply text: the program reading it acts on them, Codex itself runs nothing.
      const prompt =
        `${system}\n\nNever use tools, files or commands yourself. Only write the reply.\n\nConversation so far:\n${turns}\n\n${closing}`.slice(
          -44000
        )
      const id = `chatcmpl-${Date.now()}`
      const created = Math.floor(Date.now() / 1000)
      const usage = (u) => ({
        prompt_tokens: u.input_tokens || 0,
        completion_tokens: u.output_tokens || 0,
        total_tokens: (u.input_tokens || 0) + (u.output_tokens || 0)
      })
      try {
        const answer = await ask(prompt, controller.signal)
        if (!request.stream) {
          return reply(200, {
            id,
            object: 'chat.completion',
            created,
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
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
        const chunk = (delta, finish = null) =>
          res.write(
            `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
          )
        chunk({ role: 'assistant', content: '' })
        chunk({ content: answer.text })
        chunk({}, 'stop')
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model: MODEL, choices: [], usage: usage(answer.usage) })}\n\n`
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
          reply(502, { error: { message: error.message } })
        }
      }
    })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return server
}
