// Runs the voice service for Orca's chats: the two reply connectors, speech-to-text and the call server.
// Started by the Dev connector (or by hand for tests):
//   node runner.mjs --config <voice.json> --origins <origin,origin> [--mock-speech]
// Prints one line, {"ready":true,"port":N}, when the call server answers. It stops when its standard input
// closes, so it never outlives whoever started it, and it only ever ends the processes it started itself.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createServer } from 'node:net'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { startAdapter as startHaiku } from './haiku_adapter.mjs'
import { startAdapter as startStandIn } from './stand_in_adapter.mjs'
import { startAdapter as startOrcaClaude } from './build_claude_adapter.mjs'
import { startAdapter as startCodex } from './codex_adapter.mjs'
import { startAdapter as startApi } from './api_adapter.mjs'
import { replyEffort } from './reply_effort.mjs'

const here = import.meta.dirname
const { values: args } = parseArgs({
  options: {
    config: { type: 'string' },
    origins: { type: 'string', default: '' },
    'mock-speech': { type: 'boolean', default: false },
    // The Orca server's data folder on this computer (where orca-runtime.json is): the chat bridge reads and writes chats through it,
    // and the voiceClaude methods (--claude-from-orca) are called on its socket.
    'orca-user-data': { type: 'string' },
    // Tests only: a stand-in reply model, no Claude login needed.
    'stand-in-reply': { type: 'boolean', default: false },
    // The Claude subscription is lent by the Orca server on this computer (its voiceClaude methods; config.orcaUserData says where
    // its socket is): this runner then holds no token and starts no Claude process.
    'claude-from-orca': { type: 'boolean', default: false }
  }
})
// Where this computer keeps the models and Python. It is not part of the source.
const config = JSON.parse(readFileSync(args.config, 'utf8').replace(/^\uFEFF/, ''))
const data = config.dataDir
// Settings that may change while the service runs are read again when they are needed; an unreadable file changes nothing.
const settings = () => {
  try {
    return JSON.parse(readFileSync(args.config, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return config
  }
}
const logs = path.join(data, 'logs')
mkdirSync(logs, { recursive: true })
const note = (text) =>
  appendFileSync(path.join(logs, 'runner.log'), `${new Date().toISOString()} ${text}\n`)
const stopFile = path.join(data, `stop-${process.pid}`)

// A clean environment: no Orca, agent-session or API-key variables reach Claude, Codex or the voice.
const KEEP =
  'SYSTEMROOT SYSTEMDRIVE WINDIR PATHEXT USERPROFILE USERNAME HOMEDRIVE HOMEPATH HOME LOCALAPPDATA APPDATA TEMP TMP COMSPEC PROGRAMFILES PROGRAMFILES(X86) PROGRAMDATA COMMONPROGRAMFILES NUMBER_OF_PROCESSORS PROCESSOR_ARCHITECTURE OS'.split(
    ' '
  )
const base = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => KEEP.includes(k.toUpperCase()))
)
const search = (process.env.PATH || process.env.Path || '')
  .split(path.delimiter)
  .filter((entry) => entry && !/orca/i.test(entry))
base.PATH = [path.dirname(process.execPath), ...search].join(path.delimiter)

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

const children = []
let closing = false
function start(name, command, commandArgs, env) {
  const out = openSync(path.join(logs, `${name}.log`), 'w')
  const child = spawn(command, commandArgs, {
    cwd: here,
    env: { ...base, ...env },
    stdio: ['ignore', out, out],
    windowsHide: true
  })
  child.on('error', (error) => {
    note(`${name} did not start: ${error.code}`)
    shutdown(1)
  })
  child.on('exit', (code) => {
    note(`${name} exited (${code})`)
    shutdown(1)
  })
  children.push(child)
  note(`${name} started pid ${child.pid}`)
}

function shutdown(code) {
  if (closing) {
    return
  }
  closing = true
  // Hands the Claude subscription of the talk back to Orca before this runner goes.
  void adapter?.end?.()
  writeFileSync(stopFile, '') // the call server closes its call cleanly on this
  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null) {
        child.kill()
      }
    }
    setTimeout(() => {
      rmSync(stopFile, { force: true })
      note('stopped')
      process.exit(code)
    }, 1000)
  }, 2000)
}

// Extra lines on standard input, one JSON object each (closing it still stops everything): the Claude token the CRM lent for
// this talk, {"claudeToken": "<token>"|null, "message": "<why not>"}. It is kept in memory and goes to the reply connector only;
// it is never written to a file, a log or a command line, and the log says only that one was given or taken away.
let adapter = null
let lent = null
const lend = ({ claudeToken, message }) => {
  lent = { token: typeof claudeToken === 'string' ? claudeToken : null, message }
  adapter?.setToken?.(lent.token, lent.message)
  note(lent.token ? 'claude token given' : 'claude token taken away')
}
let heard = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  heard += chunk
  const lines = heard.split('\n')
  heard = lines.pop().slice(-100_000)
  for (const line of lines) {
    try {
      const message = JSON.parse(line)
      if (message && typeof message === 'object' && 'claudeToken' in message) {
        lend(message)
      }
    } catch {
      // Not a line for us.
    }
  }
})
process.stdin.on('end', () => shutdown(0))
process.stdin.on('error', () => shutdown(0))
process.stdin.resume()
process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

const [botPort, haikuPort, codexPort, sttPort] = [
  await freePort(),
  await freePort(),
  await freePort(),
  await freePort()
]
const token = randomBytes(24).toString('hex')
// "voiceWay" in voice.json: "subscription" (default) or "api" (the owner's own key: it costs money, so only when named). Read once at
// the start of the service.
const voiceWay = settings().voiceWay === 'api' && !args['stand-in-reply'] ? 'api' : 'subscription'
adapter = await (
  args['stand-in-reply']
    ? startStandIn
    : voiceWay === 'api'
      ? startApi
      : args['claude-from-orca']
        ? startOrcaClaude
        : startHaiku
)({
  port: haikuPort,
  token,
  work: path.join(logs, 'haiku-work'),
  userData: args['orca-user-data'] ?? config.orcaUserData,
  log: note,
  // "replyEffort" in voice.json: how much Claude thinks before it speaks. Without it: medium (reply_effort.mjs).
  effort: () => replyEffort(settings()),
  // "voiceModel": haiku (default), sonnet, opus or a full id; never Fable. Read for every reply, so a change applies from the next one.
  model: () => settings().voiceModel,
  // The API way only: "disabled" (default, Haiku 5.5 only) or "omit"; an optional hard stop {maxReplies, maxUsd, file}; faults by kind.
  thinking: () => settings().voiceThinking,
  budget: settings().voiceApiBudget,
  onFault: (kind) => note(`api way fault: ${kind}`),
  callOn: async () => {
    try {
      return Boolean(
        (await (await fetch(`http://127.0.0.1:${botPort}/orca-voice/api/health`)).json()).call
      )
    } catch {
      return false
    }
  },
  // The subscription the talk runs on is full: whoever started us asks the CRM for another one.
  onLimit: (resetsAt) =>
    process.stdout.write(`${JSON.stringify({ claudeLimit: true, resetsAt })}\n`)
})
note(`voice way: ${voiceWay}`)
if (lent) {
  adapter?.setToken?.(lent.token, lent.message)
}
// The second reply choice, on the signed-in Codex subscription. Without Codex it is just not offered.
let codex = {}
try {
  await startCodex({ port: codexPort, token, work: path.join(logs, 'codex-work') })
  codex = { CODEX_URL: `http://127.0.0.1:${codexPort}/v1` }
} catch (error) {
  note(`codex connector not available: ${error.message}`)
}

// The chat bridge: with the Orca server's data folder known, chats are read and written here, on this computer, for as long as a
// talk lasts, and no page is needed. Without it a talk uses the open page, as before. Loopback, one token, only the voice service.
const orcaUserData = args['orca-user-data'] ?? config.orcaUserData
let bridgeEnv = {}
if (orcaUserData && existsSync(path.join(orcaUserData, 'orca-runtime.json'))) {
  const app = await import('./chat_pc.generated.mjs')
  const { createChatBridge, createOrcaCaller, startBridgeServer } =
    await import('./chat_bridge.mjs')
  const bridge = createChatBridge({
    call: createOrcaCaller({ userData: orcaUserData }),
    app,
    log: note
  })
  const bridgeToken = randomBytes(24).toString('hex')
  const served = await startBridgeServer({ bridge, token: bridgeToken, log: note })
  bridgeEnv = { BRIDGE_URL: `http://127.0.0.1:${served.port}`, BRIDGE_TOKEN: bridgeToken }
  note('chat bridge ready')
}

// Which way replies take, in the log (numbers and words of the setting only): "keptOpen": false in voice.json = a new Claude program per reply.
note(`reply way: ${settings().keptOpen === false ? 'a new Claude program per reply (keptOpen false)' : 'one open conversation per call (keptOpen true)'}`)
const cache = config.modelCache
const voice = {
  ...codex,
  ...bridgeEnv,
  ADAPTER_URL: `http://127.0.0.1:${haikuPort}/v1`,
  ADAPTER_TOKEN: token,
  STT_URL: `ws://127.0.0.1:${sttPort}`,
  VOICE_ORIGINS: args.origins,
  VOICE_MODEL_CACHE: cache,
  VOICE_KOKORO_DIR: config.kokoroDir,
  VOICE_CARD_PACKAGES: config.cardPackages ?? '',
  VOICE_WAY: voiceWay,
  // "keptOpen": false in voice.json: every reply takes the old way, a new Claude program per reply (read when the voice service starts; no build needed).
  VOICE_LIVE: settings().keptOpen === false ? '0' : '1',
  // "jobAnswers": false in voice.json = what is left, what is running, what is finished and how one job goes go to the model, as before (a trial switch).
  VOICE_JOB_ANSWERS: settings().jobAnswers === false ? '0' : '1',
  // The voice's model: the family now chosen (haiku by default) and the ids the page's choices stand for. Never Fable.
  VOICE_MODEL: settings().voiceModel ?? 'haiku',
  VOICE_MODELS: JSON.stringify(
    settings().voiceModels ?? {
      haiku: 'claude-haiku-5-5',
      sonnet: 'claude-sonnet-5-6',
      opus: 'claude-opus-5-6'
    }
  ),
  VOICE_EXTRA_PACKAGES: config.extraPackages ?? '',
  VOICE_WHISPER_MODELS: JSON.stringify(config.whisperModels ?? {}),
  // The route's key for this run: only it may end a running call at the voice service.
  VOICE_ROUTE_KEY: process.env.VOICE_ROUTE_KEY ?? '',
  // Where the bots' folders are: one of them may hold the voice's version history (voice_history.py).
  VOICE_HISTORY_DIR: orcaUserData ? path.join(orcaUserData, 'bots') : '',
  // Tests and trials of the speed work can switch a part off from the runner's own environment.
  ...(process.env.VOICE_PREPARE ? { VOICE_PREPARE: process.env.VOICE_PREPARE } : {}),
  ...(process.env.VOICE_FIRST_CLAUSE ? { VOICE_FIRST_CLAUSE: process.env.VOICE_FIRST_CLAUSE } : {}),
  PYTHONUTF8: '1',
  PYTHONUNBUFFERED: '1',
  // Nothing is written into the source or into borrowed packages.
  PYTHONDONTWRITEBYTECODE: '1',
  HF_HUB_OFFLINE: '1',
  HF_HUB_DISABLE_TELEMETRY: '1',
  OPENAI_API_KEY: '',
  ANTHROPIC_API_KEY: '',
  // Model files already downloaded, read only.
  HF_HOME: path.join(cache, 'hf'),
  HOME: path.join(cache, 'home'),
  USERPROFILE: path.join(cache, 'home')
}
const mock = args['mock-speech']
if (!mock) {
  start('stt', process.execPath, [path.join(here, 'stt_router.mjs'), String(sttPort)], {
    VOICE_SPEECH_CACHE: config.speechCache
  })
}
start(
  'bot',
  config.python,
  [
    path.join(here, 'bot.py'),
    '--port',
    String(botPort),
    '--data',
    data,
    '--stop-file',
    stopFile,
    ...(mock ? ['--mock-speech'] : []),
    // Calls are not kept (no words on disk) unless this computer's settings ask for it.
    ...(config.keepCalls === true ? ['--keep-calls'] : [])
  ],
  voice
)

async function answers() {
  try {
    const response = await fetch(`http://127.0.0.1:${botPort}/orca-voice/api/health`)
    return response.ok
  } catch {
    return false
  }
}

for (let tries = 0; tries < 180 && !closing; tries += 1) {
  if (await answers()) {
    process.stdout.write(`${JSON.stringify({ ready: true, port: botPort })}\n`)
    note(`ready on 127.0.0.1:${botPort}`)
    break
  }
  await new Promise((resolve) => setTimeout(resolve, 500))
  if (tries === 179) {
    note('the call server did not answer in 90 s')
    shutdown(1)
  }
}
