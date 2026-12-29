// A stand-in for the reply model, for tests only (runner.mjs --stand-in-reply). It speaks back what it was told, and
// "tell the chat <words>" hands <words> down as a send_to_agent line, so the whole path can be checked with no login.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'

export async function startAdapter({ port, token }) {
  let turnNumber = 0
  let liveMarker = ''
  const textOf = (content) =>
    typeof content === 'string' ? content : (content || []).map((part) => part.text || '').join(' ')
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
      return reply(200, { object: 'list', data: [{ id: 'stand-in', object: 'model' }] })
    }
    if (req.method === 'POST' && req.url.startsWith('/v1/live/')) {
      // Tests: the kept-open conversation of live.py (/live/open, /turn, /note, /interrupt, /close), answered from STAND_IN_SCRIPT.
      const action = req.url.slice('/v1/live/'.length)
      let raw = ''
      req.on('data', (d) => (raw += d))
      req.on('end', async () => {
        let data = {}
        try {
          data = JSON.parse(raw || '{}')
        } catch {
          // an empty body
        }
        if (action === 'open') {
          liveMarker = /@act-[0-9a-f]{32}/.exec(String(data.system || ''))?.[0] || ''
          return reply(200, {})
        }
        if (action !== 'turn') {
          return reply(200, {})
        }
        const paragraphs = String(data.text || '').split(/\n\n+/).filter((p) => p.trim())
        // a finished-job report is asked for in several paragraphs: the whole of it is matched; anything else, its last paragraph (the owner's words)
        const said = /^The task they asked for has/.test(String(data.text || '')) ? String(data.text) : paragraphs[paragraphs.length - 1] || ''
        const rows = process.env.STAND_IN_SCRIPT ? JSON.parse(readFileSync(process.env.STAND_IN_SCRIPT, 'utf8')) : []
        const row = rows.find((r) => new RegExp(r.match, 'i').test(said))
        const answer = row
          ? [row.spoken || '', ...(row.actions || []).map((a) => `${liveMarker} ${JSON.stringify(a)}`)].join('\n').trim()
          : `You said: ${said.slice(0, 200)}.`
        if (row?.delayMs) {
          await new Promise((resolve) => setTimeout(resolve, row.delayMs))
        }
        const id = `chatcmpl-${Date.now()}`
        const chunk = (delta, finish = null) =>
          res.write(
            `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'stand-in', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
          )
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
        for (const piece of answer.match(/.{1,12}/gs) ?? []) {
          chunk({ content: piece })
        }
        chunk({}, 'stop')
        res.end('data: [DONE]\n\n')
      })
      return
    }
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return reply(404, { error: { message: 'not found' } })
    }
    let body = ''
    req.on('data', (d) => (body += d))
    req.on('end', async () => {
      // Tests: wait this long before the first word, to stand in for the real model's delay.
      const delay = Number(process.env.STAND_IN_DELAY_MS || 0)
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
      let request
      try {
        request = JSON.parse(body)
      } catch {
        return reply(400, { error: { message: 'bad json' } })
      }
      const messages = request.messages || []
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => textOf(m.content))
        .join('\n')
      const marker = /@act-[0-9a-f]{32}/.exec(system)?.[0]
      const last = [...messages].reverse().find((m) => m.role === 'user')
      const said = textOf(last?.content ?? '').trim()
      const told = /^tell (?:the|this) chat[ ,:]+(.+)$/i.exec(said)
      let text
      // Tests: STAND_IN_SCRIPT names a json file, a list of { match, spoken, actions }: the first whose pattern fits what was said
      // answers with that spoken text and those hidden lines (start_work, change_work, stop_work ...).
      const scripted = process.env.STAND_IN_SCRIPT
        ? JSON.parse(readFileSync(process.env.STAND_IN_SCRIPT, 'utf8')).find((row) => new RegExp(row.match, 'i').test(said))
        : null
      if (scripted && (marker || request.metadata?.kind === 'event')) {
        text = [scripted.spoken || '', ...(scripted.actions || []).map((a) => `${marker} ${JSON.stringify(a)}`)].join('\n').trim()
        if (scripted.delayMs) {
          await new Promise((resolve) => setTimeout(resolve, scripted.delayMs))
        }
      } else if (request.metadata?.kind === 'event') {
        text = 'That task has finished. The details are on screen.'
      } else if (told && marker) {
        text = `Checking that, I will get back to you.\n${marker} ${JSON.stringify({ name: 'send_to_agent', input: { text: told[1], delivery: 'queue' } })}`
      } else if (process.env.STAND_IN_REALISTIC) {
        // Replies shaped like the real model's: a short opening clause, then the rest.
        const replies = [
          'Sure, the chat is working on the second task and nothing has failed so far. Anything else?',
          'Checking that now, I will tell you as soon as it is done. Want anything else meanwhile?',
          'Right, the last reply says the tests passed and one file changed. Shall I read it out?',
          'The answer is four, and I can show the working on screen if you like.'
        ]
        text = replies[turnNumber++ % replies.length]
      } else {
        text = `You said: ${said || 'nothing'}.`
      }
      const id = `chatcmpl-${Date.now()}`
      const chunk = (delta, finish = null) =>
        res.write(
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'stand-in', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
        )
      if (!request.stream) {
        return reply(200, {
          id,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model: 'stand-in',
          choices: [
            { index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }
          ],
          usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }
        })
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
      chunk({ role: 'assistant', content: '' })
      for (const piece of text.match(/.{1,12}/gs) ?? []) {
        chunk({ content: piece })
        if (process.env.STAND_IN_REALISTIC) {
          await new Promise((resolve) => setTimeout(resolve, 25))
        }
      }
      chunk({}, 'stop')
      res.end('data: [DONE]\n\n')
    })
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  // The runner hands a Claude token to every adapter; this one only notes that it holds one (tests), never what it is.
  return { server, setToken: () => {} }
}
