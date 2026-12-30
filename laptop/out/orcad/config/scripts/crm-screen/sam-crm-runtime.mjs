import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { Transform } from 'node:stream'
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SAM_CRM_BASE, SAM_CRM_MANIFEST, samCrmShellUrl } from './sam-crm-paths.mjs'

const worker = fileURLToPath(new URL('./sam-crm-next-worker.cjs', import.meta.url))
const BUILD_ID = /^[0-9a-f]{24}$/
const STATIC_PREFIX = `${SAM_CRM_BASE}/_next/static/`
const TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.ico', 'image/x-icon'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.woff2', 'font/woff2']
])
const PUBLIC_FILES = new Set(['favicon.ico', 'placeholder.svg', 'robots.txt'])
const NEXT_HEADERS = [
  'accept',
  'rsc',
  'next-router-state-tree',
  'next-router-prefetch',
  'next-router-segment-prefetch',
  'next-url',
  'x-deployment-id'
]
const RESPONSE_HEADERS = [
  'content-type',
  'content-encoding',
  'content-length',
  'vary',
  'x-nextjs-stale-time',
  'x-nextjs-deployment-id'
]

/** Puts `tag` right after the first <head> of an HTML stream (looked for in the first 16 KB only). */
function headInjector(tag) {
  let held = ''
  let done = false
  return new Transform({
    transform(chunk, _encoding, callback) {
      if (done) {
        callback(null, chunk)
        return
      }
      held += chunk.toString('utf8')
      const found = /<head[^>]*>/i.exec(held)
      if (found || held.length > 16_384) {
        done = true
        const at = found ? found.index + found[0].length : 0
        const out = held.slice(0, at) + tag + held.slice(at)
        held = ''
        callback(null, Buffer.from(out, 'utf8'))
      } else {
        callback()
      }
    },
    flush(callback) {
      callback(null, held ? Buffer.from(held, 'utf8') : undefined)
    }
  })
}

function status(res, code) {
  res.writeHead(code, { 'Cache-Control': 'no-store' }).end()
}

function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

function privatePipe() {
  const name = `orca-sam-crm-${randomBytes(16).toString('hex')}`
  return process.platform === 'win32' ? `\\\\.\\pipe\\${name}` : join(tmpdir(), `${name}.sock`)
}

async function startNext(cwd, pipe) {
  const address = pipe
    ? { socketPath: privatePipe() }
    : { host: '127.0.0.1', port: await reserveLoopbackPort() }
  const env = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    TMP: process.env.TMP,
    ...(pipe
      ? { ORCA_SAM_CRM_PIPE: address.socketPath }
      : { HOSTNAME: address.host, PORT: String(address.port) }),
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1'
  }
  const child = fork(worker, [], { cwd, env, execArgv: [], silent: true, windowsHide: true })
  child.stderr.resume()
  let startupTimer
  try {
    await new Promise((resolve, reject) => {
      startupTimer = setTimeout(() => reject(new Error('CRM runtime timed out')), 15_000)
      child.once('error', reject)
      child.once('exit', () => reject(new Error('CRM runtime stopped')))
      let output = ''
      child.stdout.on('data', (data) => {
        output = (output + data).slice(-4096)
        if (/\bReady in\b/.test(output)) {
          resolve()
        }
      })
    })
  } catch (error) {
    child.kill()
    throw error
  } finally {
    clearTimeout(startupTimer)
  }
  return { address, child }
}

function assetPath(url, currentId, runtimeDir) {
  if (url.pathname.startsWith(STATIC_PREFIX)) {
    let asset
    try {
      asset = decodeURIComponent(url.pathname.slice(STATIC_PREFIX.length))
    } catch {
      return null
    }
    if (
      !/^[A-Za-z0-9_@.[\]()-]+(?:\/[A-Za-z0-9_@.[\]()-]+)*$/.test(asset) ||
      asset.split('/').some((part) => part === '.' || part === '..')
    ) {
      return null
    }
    const requested = url.searchParams.get('dpl')
    const id =
      BUILD_ID.test(requested ?? '') && existsSync(join(runtimeDir, requested, 'server.js'))
        ? requested
        : currentId
    return { file: join(runtimeDir, id, '.next', 'static', asset), immutable: true }
  }
  const leaf = url.pathname.slice(SAM_CRM_BASE.length + 1)
  if (/^excalidraw\/fonts\/[\w-]+\/[\w.-]+\.woff2$/.test(leaf)) {
    return { file: join(runtimeDir, currentId, 'public', leaf), immutable: false }
  }
  if (PUBLIC_FILES.has(leaf)) {
    return { file: join(runtimeDir, currentId, 'public', leaf), immutable: false }
  }
  return null
}

async function serveAsset(asset, req, res) {
  const info = await stat(asset.file).catch(() => null)
  if (!info?.isFile()) {
    return status(res, 404)
  }
  res.writeHead(200, {
    'Content-Type': TYPES.get(extname(asset.file)) ?? 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': asset.immutable ? 'private, max-age=31536000, immutable' : 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff'
  })
  if (req.method === 'HEAD') {
    return res.end()
  }
  const stream = createReadStream(asset.file)
  stream.once('error', () => res.destroy())
  res.once('close', () => stream.destroy())
  stream.pipe(res)
}

export function createSamCrmRuntime({
  uiRoot,
  runtimeDir,
  publicOrigin,
  // The page's own address when one runtime serves more than one (the public address and this computer's own).
  originOf = () => publicOrigin,
  // A script tag to put at the start of the head of every CRM page (null: none).
  injectHead = () => null,
  trackResponse,
  // The CRM's file storage: its pages send and fetch file bytes there directly, through short-lived signed links.
  storageOrigins = ['https://s3.us-east-005.backblazeb2.com'],
  // For the Orca Build screen: a fixed package instead of the web build's manifest, and a pipe instead of a port.
  packageId,
  pipe = false
}) {
  let runtime

  function buildId() {
    if (!runtimeDir) {
      return null
    }
    try {
      const id = packageId ?? JSON.parse(readFileSync(join(uiRoot(), SAM_CRM_MANIFEST), 'utf8')).id
      return BUILD_ID.test(id) && existsSync(join(runtimeDir, id, 'server.js')) ? id : null
    } catch {
      return null
    }
  }

  async function nextServer(id) {
    if (runtime?.id !== id) {
      const previous = runtime
      const entry = { id, start: startNext(join(runtimeDir, id), pipe) }
      runtime = entry
      void entry.start.then(
        ({ child }) => {
          child.once('exit', () => {
            if (runtime === entry) {
              runtime = undefined
            }
          })
          if (previous) {
            void previous.start.then(({ child: old }) => old.kill()).catch(() => {})
          }
        },
        () => {
          if (runtime === entry) {
            runtime = previous
          }
        }
      )
    }
    return runtime.start
  }

  async function serve(req, res, url, session, id) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return status(res, 405)
    }
    const asset = assetPath(url, id, runtimeDir)
    if (asset) {
      trackResponse(session, req, res)
      await serveAsset(asset, req, res)
      return
    }
    if (
      url.pathname === `${SAM_CRM_BASE}/_next` ||
      url.pathname.startsWith(`${SAM_CRM_BASE}/_next/`)
    ) {
      return status(res, 404)
    }
    if (req.headers['sec-fetch-dest'] === 'document') {
      res
        .writeHead(303, {
          Location: samCrmShellUrl(url),
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer'
        })
        .end()
      return
    }

    const { address } = await nextServer(id)
    const headers = {}
    for (const name of NEXT_HEADERS) {
      if (typeof req.headers[name] === 'string') {
        headers[name] = req.headers[name]
      }
    }
    const upstream = http.request(
      {
        ...address,
        method: req.method,
        path: url.pathname + url.search,
        headers
      },
      (next) => {
        const outgoing = {
          'Cache-Control': 'no-store',
          'Content-Security-Policy':
            `frame-ancestors 'self'; base-uri 'none'; object-src 'none'; ` +
            `connect-src ${[`${originOf(req)}${SAM_CRM_BASE}/`, ...storageOrigins].join(' ')}; ` +
            `script-src 'unsafe-inline' ${originOf(req)}${SAM_CRM_BASE}/; ` +
            `worker-src 'self' blob:`,
          'Cross-Origin-Resource-Policy': 'same-origin',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'X-Content-Type-Options': 'nosniff'
        }
        for (const name of RESPONSE_HEADERS) {
          if (next.headers[name]) {
            outgoing[name] = next.headers[name]
          }
        }
        const location = next.headers.location
        if (location && (location === SAM_CRM_BASE || location.startsWith(`${SAM_CRM_BASE}/`))) {
          outgoing.Location = location
        }
        const tag = /^text\/html/i.test(String(next.headers['content-type']))
          ? injectHead(req)
          : null
        if (tag) {
          delete outgoing['content-length']
        }
        res.writeHead(next.statusCode, outgoing)
        res.once('close', () => next.destroy())
        if (tag) {
          next.pipe(headInjector(tag)).pipe(res)
        } else {
          next.pipe(res)
        }
      }
    )
    trackResponse(session, req, res, upstream)
    upstream.setTimeout(30_000, () => upstream.destroy())
    upstream.once('error', () => {
      if (res.headersSent) {
        res.destroy()
      } else {
        status(res, 502)
      }
    })
    upstream.end()
  }

  /** Resolves once the CRM helper has exited. */
  async function close() {
    const closing = runtime
    runtime = undefined
    const started = await closing?.start.catch(() => null)
    if (started && started.child.exitCode === null && started.child.signalCode === null) {
      const exited = new Promise((resolve) => started.child.once('exit', resolve))
      started.child.kill()
      await exited
    }
  }

  return { buildId, serve, close }
}
