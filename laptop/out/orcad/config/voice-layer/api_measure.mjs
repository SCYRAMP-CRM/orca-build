// The morning measurement of the Claude API way (item 357): do answers come sooner than with the subscription?
//
//   node api_measure.mjs --batches <folder with batch-a.json and batch-p3.json> --out <folder>             prints the plan, sends nothing
//   node api_measure.mjs --batches <folder> --out <folder> --stand-in                                      the whole run against a stand-in on this PC
//   node api_measure.mjs --batches <folder> --out <folder> --confirm                                       the real one: uses the saved API key
//
// It runs the same made-up sentences as part 1's section 3 (the batches from bench\texts_a.py and texts_p3.py), through the API connector
// (api_adapter.mjs) exactly as the voice would call it, and compares first-word times with the subscription's recorded ones.
// HARD LIMITS, in the program and not changeable upwards: at most 300 replies and never more than 2 US dollars in all. The count is kept in
// a ledger file of numbers, so a second run, or a restart, goes on from what is already spent. A stop of any kind ends the whole run.
// Made-up chats only: nothing here touches an Orca chat, a call or the owner's data. The key is read by api_key.mjs and stays in memory.
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { startAdapter } from './api_adapter.mjs'
import { apiKeyFolder, apiKeyStored, readApiKey } from './api_key.mjs'

export const HARD_MAX_REPLIES = 300
export const HARD_MAX_USD = 2

const STATE_MARK = '\n\nThis chat, right now:\n'

/**
 * What is measured, in order of importance (a stop leaves the first ones done).
 * mode live  = one conversation per batch, as in a call (open once, each sentence a turn)
 * mode whole = every sentence on its own with its full instructions and the conversation so far, as the subscription numbers were taken
 */
export const PLAN = [
  {
    name: 'Haiku, low effort, thinking off, open conversation',
    mode: 'live',
    model: 'haiku',
    effort: 'low',
    thinking: 'disabled',
    batches: ['batch-a', 'batch-p3']
  },
  {
    name: 'Haiku, low effort, thinking off, each sentence on its own',
    mode: 'whole',
    model: 'haiku',
    effort: 'low',
    thinking: 'disabled',
    batches: ['batch-a', 'batch-p3']
  },
  {
    name: 'Haiku, low effort, thinking left to Haiku, open conversation',
    mode: 'live',
    model: 'haiku',
    effort: 'low',
    thinking: 'omit',
    batches: ['batch-a', 'batch-p3']
  },
  {
    name: 'Haiku, low effort, thinking off, open conversation, chat not read ahead',
    mode: 'live',
    model: 'haiku',
    effort: 'low',
    thinking: 'disabled',
    readAhead: false,
    batches: ['batch-p3']
  },
  {
    name: 'Haiku, medium effort, thinking off, open conversation',
    mode: 'live',
    model: 'haiku',
    effort: 'medium',
    thinking: 'disabled',
    batches: ['batch-p3']
  },
  {
    name: 'Sonnet, low effort, open conversation',
    mode: 'live',
    model: 'sonnet',
    effort: 'low',
    thinking: 'omit',
    batches: ['batch-a', 'batch-p3'],
    most: 30
  },
  {
    name: 'Opus, low effort, open conversation',
    mode: 'live',
    model: 'opus',
    effort: 'low',
    thinking: 'omit',
    batches: ['batch-a', 'batch-p3'],
    most: 30
  }
]

const median = (xs) =>
  xs.length ? [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)] : null
const percentile = (xs, p) =>
  xs.length
    ? [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]
    : null

const freePort = () =>
  new Promise((resolve) => {
    const s = createNetServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })

/** A tiny stand-in for the Claude API (for the dry run): three pieces of words, made-up usage. */
async function startStandIn() {
  let n = 0
  const server = createServer((req, res) => {
    req.resume()
    req.on('end', async () => {
      n += 1
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const e = (type, data) =>
        res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      e('message_start', {
        message: {
          content: [],
          usage: {
            input_tokens: 40,
            output_tokens: 1,
            cache_read_input_tokens: 1200,
            cache_creation_input_tokens: 30
          }
        }
      })
      e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
      for (const piece of [`Stand-in reply ${n}`, ' in three', ' pieces.']) {
        await new Promise((r) => setTimeout(r, 15))
        e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: piece } })
      }
      e('content_block_stop', { index: 0 })
      e('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } })
      e('message_stop', {})
      res.end()
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((r) => server.close(r))
  }
}

/** The fixed part of the instructions and the chat's state block, which the open conversation takes separately. */
function split(system) {
  const at = system.indexOf(STATE_MARK)
  return at === -1
    ? { fixed: system, state: '' }
    : { fixed: system.slice(0, at), state: system.slice(at + 2) }
}

/** Reads one answer from the connector: the time to the first word, the whole time and the words. */
async function ask(url, headers, body) {
  const t0 = performance.now()
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  if (response.status !== 200) {
    const parsed = await response.json().catch(() => ({}))
    return {
      fault: parsed.error?.code ?? `http-${response.status}`,
      words: parsed.error?.message ?? ''
    }
  }
  let firstMs = null
  let text = ''
  let buffer = ''
  const decoder = new TextDecoder()
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true })
    for (let at = buffer.indexOf('\n\n'); at !== -1; at = buffer.indexOf('\n\n')) {
      const frame = buffer.slice(0, at)
      buffer = buffer.slice(at + 2)
      if (frame.startsWith('data: ') && frame !== 'data: [DONE]') {
        const piece = JSON.parse(frame.slice(6)).choices?.[0]?.delta?.content
        if (piece) {
          firstMs ??= performance.now() - t0
          text += piece
        }
      }
    }
  }
  return { firstMs, totalMs: performance.now() - t0, text }
}

/**
 * Runs the plan. Returns {rows, stopped, spent}. `options`: batches (folder), out (folder), ledger (file), standIn (bool), confirm (bool),
 * maxReplies / maxUsd (can only be lowered), plan (for tests).
 */
export async function runMeasurement(options) {
  const maxReplies = Math.min(HARD_MAX_REPLIES, options.maxReplies ?? HARD_MAX_REPLIES)
  const maxUsd = Math.min(HARD_MAX_USD, options.maxUsd ?? HARD_MAX_USD)
  const plan = options.plan ?? PLAN
  if (!options.standIn && !options.confirm) {
    return { sent: false, plan, maxReplies, maxUsd }
  }
  const standIn = options.standIn ? await startStandIn() : null
  const folder = options.standIn ? null : await apiKeyFolder()
  const ledger =
    options.ledger ??
    (folder ? path.join(folder, 'api-measure-ledger.json') : path.join(options.out, 'ledger.json'))
  const readKey = options.standIn
    ? async () => ({ ok: true, key: 'sk-ant-api03-STAND-IN-not-a-key-0000000000' })
    : readApiKey
  if (!options.standIn && !(await apiKeyStored())) {
    throw new Error('No API key is saved. Double-click set-claude-api-key.cmd first.')
  }
  const batches = Object.fromEntries(
    [...new Set(plan.flatMap((p) => p.batches))].map((b) => [
      b,
      JSON.parse(readFileSync(path.join(options.batches, `${b}.json`), 'utf8')).items
    ])
  )
  const port = await freePort()
  const token = 'measure'
  const current = { model: 'haiku', effort: 'low', thinking: 'disabled' }
  let readAhead = true
  const adapter = await startAdapter({
    port,
    token,
    readKey,
    apiBase: standIn?.base ?? undefined,
    effort: () => current.effort,
    model: () => current.model,
    thinking: () => current.thinking,
    readAhead: () => readAhead,
    budget: { maxReplies, maxUsd, file: ledger }
  })
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
  const base = `http://127.0.0.1:${port}`
  const post = (p, body = {}) =>
    fetch(`${base}${p}`, { method: 'POST', headers, body: JSON.stringify(body) }).then((r) =>
      r.json().catch(() => ({}))
    )
  const rows = []
  let stopped = null
  try {
    for (const run of plan) {
      Object.assign(current, { model: run.model, effort: run.effort, thinking: run.thinking })
      readAhead = run.readAhead ?? true
      let made = 0
      for (const batchName of run.batches) {
        const items = batches[batchName]
        if (run.most && made >= run.most) {
          continue // the allowance for this model is used: no new conversation to open
        }
        if (run.mode === 'live') {
          const { fixed, state } = split(items[0].system)
          const opened = await fetch(`${base}/v1/live/open`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ system: fixed, first: state })
          })
          if (opened.status !== 200) {
            stopped = {
              run: run.name,
              why: (await opened.json().catch(() => ({}))).error ?? { message: 'open failed' }
            }
            break
          }
        }
        let lastState = split(items[0].system).state
        for (const [i, item] of items.entries()) {
          if (run.most && made >= run.most) {
            break
          }
          let result
          if (run.mode === 'live') {
            const { state } = split(item.system)
            const changed = state && state !== lastState ? `${state}\n\n` : ''
            lastState = state || lastState
            result = await ask(`${base}/v1/live/turn`, headers, { text: `${changed}${item.name}` })
          } else {
            result = await ask(`${base}/v1/chat/completions`, headers, {
              stream: true,
              messages: [
                { role: 'system', content: item.system },
                { role: 'user', content: item.prompt }
              ]
            })
          }
          made += 1
          const stats = adapter.stats().at(-1) ?? {}
          if (result.fault) {
            stopped = { run: run.name, item: i, why: { code: result.fault, message: result.words } }
            break
          }
          rows.push({
            run: run.name,
            batch: batchName,
            n: i + 1,
            name: item.name,
            firstMs: Math.round(result.firstMs ?? -1),
            totalMs: Math.round(result.totalMs),
            apiFirstMs: stats.firstMs ?? null,
            input: stats.input ?? null,
            cacheRead: stats.cacheRead ?? null,
            cacheWrite: stats.cacheWrite ?? null,
            output: stats.output ?? null,
            usd: stats.usd ?? null,
            text: result.text
          })
        }
        if (run.mode === 'live') {
          await post('/v1/live/close')
        }
        if (stopped) {
          break
        }
      }
      if (stopped) {
        break
      }
    }
  } finally {
    await adapter.end()
    await standIn?.close()
  }
  return {
    sent: true,
    rows,
    stopped,
    spent: JSON.parse(existsSync(ledger) ? readFileSync(ledger, 'utf8') : '{"replies":0,"usd":0}'),
    maxReplies,
    maxUsd,
    ledger
  }
}

/** The subscription's recorded first-word times (bench\batch-*-out.json), for the comparison; nothing if the files are not there. */
export function subscriptionNumbers(folder) {
  const out = {}
  for (const name of ['batch-a-out', 'batch-p3-out', 'batch-p3b-out']) {
    const file = path.join(folder ?? '', `${name}.json`)
    if (folder && existsSync(file)) {
      out[name] = JSON.parse(readFileSync(file, 'utf8'))
        .map((r) => r.firstMs)
        .filter((x) => x > 0)
    }
  }
  return out
}

export function report(result, subscription = {}) {
  const lines = ['# Claude API way: first-word times (made-up chats)', '']
  lines.push(
    `Replies made: ${result.spent.replies} of at most ${result.maxReplies}. Spent: ${result.spent.usd.toFixed(4)} US dollars of at most ${result.maxUsd}.`
  )
  if (result.stopped) {
    lines.push(
      '',
      `**Stopped early** in "${result.stopped.run}": ${result.stopped.why.code ?? ''} ${result.stopped.why.message ?? ''}`
    )
  }
  lines.push(
    '',
    '| Run | Replies | First word, median ms | 90th % ms | Worst ms | Whole answer, median ms | Cache read share | Dollars |',
    '|---|---|---|---|---|---|---|---|'
  )
  const byRun = Map.groupBy(result.rows, (r) => r.run)
  for (const [run, rows] of byRun) {
    const first = rows.map((r) => r.firstMs).filter((x) => x >= 0)
    const read = rows.reduce((s, r) => s + (r.cacheRead ?? 0), 0)
    const all = rows.reduce(
      (s, r) => s + (r.cacheRead ?? 0) + (r.cacheWrite ?? 0) + (r.input ?? 0),
      0
    )
    lines.push(
      `| ${run} | ${rows.length} | ${median(first)} | ${percentile(first, 90)} | ${Math.max(...first)} | ${median(rows.map((r) => r.totalMs))} | ${all ? `${Math.round((100 * read) / all)}%` : 'n/a'} | ${rows.reduce((s, r) => s + (r.usd ?? 0), 0).toFixed(4)} |`
    )
  }
  const sub = Object.entries(subscription)
  if (sub.length) {
    lines.push(
      '',
      'The subscription, recorded earlier with the same sentences (first word, ms):',
      '',
      '| Batch | Replies | Median | 90th % | Worst |',
      '|---|---|---|---|---|'
    )
    for (const [name, xs] of sub) {
      lines.push(
        `| ${name} | ${xs.length} | ${median(xs)} | ${percentile(xs, 90)} | ${Math.max(...xs)} |`
      )
    }
  }
  lines.push(
    '',
    'First word = from the moment the voice sends the words to the connector until the first word comes back. The API connector adds no wait of its own.'
  )
  return lines.join('\n')
}

async function main() {
  const { values } = parseArgs({
    options: {
      batches: { type: 'string' },
      out: { type: 'string' },
      subscription: { type: 'string' },
      ledger: { type: 'string' },
      'stand-in': { type: 'boolean', default: false },
      confirm: { type: 'boolean', default: false },
      'max-replies': { type: 'string' },
      'max-usd': { type: 'string' }
    }
  })
  if (!values.batches || !values.out) {
    console.log('Needs --batches <folder> and --out <folder>. See the top of api_measure.mjs.')
    process.exit(2)
  }
  mkdirSync(values.out, { recursive: true })
  const result = await runMeasurement({
    batches: values.batches,
    out: values.out,
    ledger: values.ledger,
    standIn: values['stand-in'],
    confirm: values.confirm,
    maxReplies: values['max-replies'] ? Number(values['max-replies']) : undefined,
    maxUsd: values['max-usd'] ? Number(values['max-usd']) : undefined
  })
  if (!result.sent) {
    console.log(
      `Nothing was sent. Plan (at most ${result.maxReplies} replies and ${result.maxUsd} US dollars in all):`
    )
    for (const run of result.plan) {
      console.log(
        `- ${run.name}: ${run.batches.join(' + ')}${run.most ? ` (at most ${run.most})` : ''}`
      )
    }
    console.log(
      'Add --confirm to run it for real with the saved API key, or --stand-in to run it against a stand-in on this PC.'
    )
    return
  }
  writeFileSync(path.join(values.out, 'results.json'), JSON.stringify(result, null, 1))
  const text = report(result, subscriptionNumbers(values.subscription))
  writeFileSync(path.join(values.out, 'report.md'), text)
  console.log(text)
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  await main()
}
