// Voice for chats, under /orca-voice on Dev's own address. The voice service is a separate process on
// loopback (config/voice-layer/runner.mjs): it starts with the first call, stops after half an hour without
// one, and stops with the connector. Its settings file names the runner and where the models are.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import http from 'node:http'
import { smallChatHandler } from './small_chat.mjs'

const PREFIX = '/orca-voice/'
// Only what the page needs is passed on; the service's other addresses stay on this computer.
// A native client sends its connection candidates after the offer with PATCH, and ends a talk with /end.
const ROUTES = new Map([
  ['/orca-voice/api/offer', ['POST', 'PATCH']],
  ['/orca-voice/api/end', ['POST']],
  ['/orca-voice/api/chats', ['GET']],
  ['/orca-voice/api/options', ['GET']],
  // Own voice only (item 350): what is set up, a recorded sample (raw sound, the only large body), delete the voice print.
  ['/orca-voice/api/own-voice', ['GET']],
  ['/orca-voice/api/own-voice/enroll', ['POST']],
  ['/orca-voice/api/own-voice/delete', ['POST']],
  // The phone's small chat (item 365): the last texts of the Assistant chat, and one typed message. Never starts the voice service.
  ['/orca-voice/small-chat', ['GET', 'POST']]
])
const MAX_BODY = 200_000
const MAX_SAMPLE = 1_500_000 // 45 s of 16 kHz 16-bit sound

export function createVoiceRoute({
  configFile,
  publicOrigin,
  // Optional: the origin the request came in by, when the connector answers to several names.
  originOf = () => publicOrigin,
  canUse,
  log = () => {},
  idleMs = 30 * 60_000,
  checkMs = 60_000,
  startMs = 120_000,
  runnerArgs = [],
  // Optional: the runner to start, when the running release (not the settings file) says where it is.
  runner = null,
  // Optional: extra environment for the runner (Orca's own server needs ELECTRON_RUN_AS_NODE to start it with its own program).
  runnerEnv = null,
  // Optional: (send) => the talk's Claude subscription (voice-claude-token.mjs). Without it no token is lent: the voice then
  // answers only with its stand-in reply model (tests); it never falls back to this computer's own Claude login.
  makeClaude = null,
  // A talk's subscription is given back this long after the voice service says no call is going on.
  talkEndMs = 20_000,
  talkCheckMs = 10_000,
  // (req, res, answer, config) => the small chat's answer; a stand-in in tests.
  smallChat = smallChatHandler
}) {
  let service = null
  // Sent with what this route passes on, and known only to the service it starts: nobody else can end a call there.
  const routeKey = randomBytes(24).toString('base64url')
  // What the voice service was last told about its Claude token (memory only).
  let lent = { token: null, message: '' }
  const claude = makeClaude?.((token, message) => {
    lent = { token, message }
    pushToken()
  })
  let talkCheck = null

  /** One JSON line on the service's input, which stays a stop signal when it closes. */
  function pushToken() {
    const running = service
    if (!running || !running.ready) {
      return
    }
    running.child.stdin.write(
      `${JSON.stringify({ claudeToken: lent.token, message: lent.message })}\n`
    )
  }

  async function talkOver() {
    clearInterval(talkCheck)
    talkCheck = null
    await claude?.end()
  }

  function watchTalk() {
    if (talkCheck || !claude) {
      return
    }
    talkCheck = setInterval(() => {
      const running = service
      if (!claude.active()) {
        void talkOver()
        return
      }
      if (!running) {
        void talkOver()
        return
      }
      if (Date.now() - claude.lastOfferAt() < talkEndMs) {
        return
      }
      void running.port
        .then((port) =>
          fetch(`http://127.0.0.1:${port}/orca-voice/api/health`, {
            signal: AbortSignal.timeout(5000)
          })
        )
        .then((response) => response.json())
        .then((health) => {
          if (!health.call) {
            void talkOver()
          }
        })
        .catch(() => {})
    }, talkCheckMs)
    talkCheck.unref?.()
  }
  const seen = new Set([publicOrigin])
  // Every origin a call came from is allowed to reach the service's own check.
  const allOrigins = () => [...seen].join(',')
  let check = null
  let lastUsed = 0
  // The sign-in that started the talk now running: signing out ends it.
  let talkSession = null

  /** "pc" when the server's data folder is known here, so the voice service can read and write chats itself. The folder is the one the
   *  runner is started with (as the runner reads it: its argument first), else the settings file's. */
  function userDataOf(config) {
    const at = runnerArgs.indexOf('--orca-user-data')
    return at !== -1 ? runnerArgs[at + 1] : config.orcaUserData
  }

  function bridgeOf(config) {
    const folder = userDataOf(config)
    return typeof folder === 'string' && existsSync(join(folder, 'orca-runtime.json'))
      ? 'pc'
      : 'page'
  }

  function settings() {
    try {
      const config = JSON.parse(readFileSync(configFile, 'utf8').replace(/^\uFEFF/, ''))
      const file = runner ?? config.runner
      return typeof file === 'string' && existsSync(file) ? { ...config, runner: file } : null
    } catch {
      return null
    }
  }

  function stop() {
    clearInterval(check)
    check = null
    const running = service
    service = null
    void talkOver()
    // The runner ends its own children when its input closes.
    running?.child.stdin.end()
  }

  async function idle(port) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/orca-voice/api/health`, {
        signal: AbortSignal.timeout(5000)
      })
      if ((await response.json()).call) {
        lastUsed = Date.now()
      }
    } catch {
      // A service that no longer answers is as good as idle.
    }
    return Date.now() - lastUsed >= idleMs
  }

  function start() {
    const config = settings()
    if (!config) {
      return Promise.reject(new Error('voice is not set up'))
    }
    const child = spawn(
      typeof config.node === 'string' ? config.node : process.execPath,
      [config.runner, '--config', configFile, '--origins', allOrigins(), ...runnerArgs],
      {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
        env: { ...process.env, ...runnerEnv, VOICE_ROUTE_KEY: routeKey }
      }
    )
    const started = { child, port: null, ready: false }
    started.port = new Promise((resolve, reject) => {
      let output = ''
      const timer = setTimeout(() => {
        reject(new Error('the voice service did not start in time'))
        child.stdin.end()
      }, startMs)
      const failed = () => {
        clearTimeout(timer)
        if (service === started) {
          service = null
          clearInterval(check)
        }
        log('voice service stopped')
        reject(new Error('the voice service did not start'))
      }
      child.on('error', failed)
      child.on('exit', failed)
      child.stdin.on('error', () => {})
      let limits = ''
      child.stdout.on('data', (chunk) => {
        // The voice service's reply ran into the subscription's limit: the CRM is asked for another one.
        limits += chunk
        const lines = limits.split('\n')
        limits = lines.pop().slice(-10_000)
        for (const entry of lines) {
          if (entry.startsWith('{"claudeLimit"')) {
            try {
              claude?.limit(JSON.parse(entry).resetsAt ?? undefined)
            } catch {
              // Not a line for us.
            }
          }
        }
        if (started.ready) {
          return
        }
        output += chunk
        const line = output.split('\n').find((entry) => entry.startsWith('{"ready":true'))
        if (line) {
          clearTimeout(timer)
          started.ready = true
          const { port } = JSON.parse(line)
          log(`voice service ready on 127.0.0.1:${port}`)
          pushToken()
          lastUsed = Date.now()
          check = setInterval(() => {
            void idle(port).then((yes) => {
              if (yes && service === started) {
                log('voice service idle')
                stop()
              }
            })
          }, checkMs)
          check.unref()
          resolve(port)
        }
      })
    })
    log(`voice service starting, pid ${child.pid}`)
    return started
  }

  function answer(res, status, body) {
    res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' })
    res.end(body === undefined ? undefined : JSON.stringify(body))
  }

  function forward(req, res, port, path, session) {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port,
        method: req.method,
        path,
        // Nothing of the sign-in goes to the service.
        headers: {
          'x-voice-route': routeKey,
          // Who the voice print belongs to: a one-way hash of the sign-in's person, never the sign-in itself. Absent: one shared print.
          ...(typeof session?.person === 'string' && session.person
            ? {
                'x-voice-person': createHash('sha256')
                  .update(`orca-voice-person:${session.person}`)
                  .digest('hex')
                  .slice(0, 32)
              }
            : {}),
          // The owner's own sign-in (item 363): the library may answer and be written to only then. Set here from the sign-in, never from the request.
          ...(session?.owner === true ? { 'x-voice-owner': '1' } : {}),
          // Which microphone a voice sample was made on: a hash made by the page.
          ...(/^[0-9a-f]{32}$/.test(req.headers['x-voice-microphone'] ?? '')
            ? { 'x-voice-microphone': req.headers['x-voice-microphone'] }
            : {}),
          ...(req.headers.origin ? { origin: req.headers.origin } : {}),
          ...(req.headers['content-type'] ? { 'content-type': req.headers['content-type'] } : {}),
          ...(req.headers['content-length']
            ? { 'content-length': req.headers['content-length'] }
            : {})
        }
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, {
          'Cache-Control': 'no-store',
          'Content-Type': up.headers['content-type'] ?? 'application/json'
        })
        up.pipe(res)
      }
    )
    upstream.on('error', () => (res.headersSent ? res.destroy() : answer(res, 502)))
    req.pipe(upstream)
  }

  /** True when the request was for voice, whatever the answer. */
  async function handle(req, res, session, address) {
    const origin = originOf(req, address)
    const { pathname } = new URL(req.url, origin)
    if (!pathname.startsWith(PREFIX)) {
      return false
    }
    const allowed = canUse(req, session, address)
    if (allowed) {
      seen.add(origin)
    }
    if (pathname === '/orca-voice/status' && req.method === 'GET') {
      // `bridge`: who reads the chat and carries out what is said. "pc": the voice service on this computer, no page needed;
      // "page": the open page (item 189). The client says which it uses when it starts a talk, so only one side ever acts.
      const config = allowed ? settings() : null
      answer(
        res,
        200,
        config
          ? {
              voice: true,
              bridge: bridgeOf(config),
              smallChat: bridgeOf(config) === 'pc'
            }
          : { voice: false }
      )
      return true
    }
    const methods = ROUTES.get(pathname)
    const sameOrigin =
      req.method === 'GET' ||
      (req.headers.origin === origin && req.headers['sec-fetch-site'] === 'same-origin')
    if (!allowed || !sameOrigin || !methods?.includes(req.method)) {
      answer(res, allowed && !methods ? 404 : 403)
      return true
    }
    const limit = pathname === '/orca-voice/api/own-voice/enroll' ? MAX_SAMPLE : MAX_BODY
    if (Number(req.headers['content-length'] ?? 0) > limit) {
      answer(res, 413)
      return true
    }
    if (pathname === '/orca-voice/small-chat') {
      const config = settings()
      if (config && bridgeOf(config) === 'pc') {
        await smallChat(req, res, answer, { ...config, orcaUserData: userDataOf(config) })
      } else {
        answer(res, 404)
      }
      return true
    }
    if (claude && pathname === '/orca-voice/api/offer') {
      // A talk needs the subscription first: no subscription, no talk, and the person is told why in plain words.
      const got = await claude.ensure(session)
      if (!got.ok) {
        answer(res, got.status, { code: got.code, message: got.message })
        return true
      }
      watchTalk()
    }
    service ??= start()
    lastUsed = Date.now()
    if (pathname === '/orca-voice/api/offer' && req.method === 'POST') {
      talkSession = session
    }
    try {
      const port = await service.port
      pushToken()
      forward(req, res, port, pathname, session)
    } catch (error) {
      log(error.message)
      answer(res, 503)
    }
    return true
  }

  /** Starts the voice service now, so the first call does not wait for the speech models. */
  function warm() {
    service ??= start()
    lastUsed = Date.now()
    return service.port.then(
      () => true,
      () => false
    )
  }

  /** A sign-in ended: a talk it started ends with it. */
  async function revoked(session) {
    if (!service || !session || talkSession !== session) {
      return
    }
    talkSession = null
    try {
      const port = await service.port
      await fetch(`http://127.0.0.1:${port}/orca-voice/api/end`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: publicOrigin,
          'x-voice-route': routeKey
        },
        body: JSON.stringify({ all: true }),
        signal: AbortSignal.timeout(5000)
      })
    } catch {
      // No service, or one that does not answer: there is no talk to end.
    }
  }

  return { handle, stop, warm, revoked }
}
