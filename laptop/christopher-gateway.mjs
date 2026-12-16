import { createServer, request as httpRequest } from 'node:http'
import { connect } from 'node:net'
import { createCrmSessionGate } from './crm-gate/crm-session-gate.mjs'

export const loopback = '127.0.0.1'
const gateHeader = 'x-orca-laptop-gate-token'
const markers = (standardUrl) => '<meta name="orca-crm-gated" content="dev">' +
  '<meta name="orca-local-direct-entry" content="dev">' +
  '<meta name="orca-laptop-mode" content="christopher">' +
  (standardUrl ? '<meta name="orca-laptop-standard-url" content="' + standardUrl + '">' : '')
const noStore = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }

function isTrustedRequest(request, origin) {
  return request.socket.remoteAddress === loopback &&
    request.headers.host === origin.host &&
    (request.headers.origin === undefined || request.headers.origin === origin.origin)
}

function hasSameOrigin(request, origin) {
  return request.headers.origin === origin.origin &&
    (request.headers['sec-fetch-site'] === undefined || request.headers['sec-fetch-site'] === 'same-origin')
}

function forwardHeaders(request, route, gate, { upgrade = false } = {}) {
  const headers = { ...request.headers }
  const cookie = gate.stripCookie(request.headers.cookie)
  if (cookie) headers.cookie = cookie
  else delete headers.cookie
  for (const name of Object.keys(headers)) {
    if (name.startsWith('x-forwarded-') || name === 'forwarded' ||
        name === 'x-orca-update-token' || name === gateHeader) {
      delete headers[name]
    }
  }
  headers.host = loopback + ':' + route.port
  if (headers.origin !== undefined) headers.origin = 'http://' + headers.host
  headers[gateHeader] = route.token

  if (!upgrade) {
    delete headers.connection
    delete headers['proxy-connection']
    delete headers.upgrade
  }
  return headers
}

function writeUnavailable(response) {
  if (!response.headersSent) {
    response.writeHead(503, { ...noStore, 'Retry-After': '2' })
    response.end()
  } else {
    response.destroy()
  }
}

function denyUpgrade(socket, status = 403) {
  const reason = status === 401 ? 'Unauthorized' : status === 503 ? 'Service Unavailable' : 'Forbidden'
  socket.end('HTTP/1.1 ' + status + ' ' + reason + '\r\nConnection: close\r\n' +
    'Cache-Control: no-store\r\nContent-Length: 0\r\n\r\n')
}

function rewrittenLocation(value, route, origin) {
  if (!value || !/^https?:\/\//i.test(value)) return value
  try {
    const parsed = new URL(value)
    if (parsed.hostname === loopback && Number(parsed.port) === route.port) {
      return origin.origin + parsed.pathname + parsed.search + parsed.hash
    }
  } catch {
    // Let the browser handle a malformed header.
  }
  return value
}

function forwardHttp(request, response, path, route, gate, session, origin, marker) {
  const headers = forwardHeaders(request, route, gate)
  // The signed-in HTML document gets the gate markers before it reaches the browser.
  headers['accept-encoding'] = 'identity'
  if (path.pathname === '/web-index.html' || path.pathname === '/orca' || path.pathname === '/') {
    delete headers['if-none-match']
    delete headers['if-modified-since']
    delete headers.range
  }
  const outbound = httpRequest({
    hostname: loopback, port: route.port, method: request.method, path: path.pathname + path.search, headers
  }, (inbound) => {
    const outgoing = { ...inbound.headers }
    delete outgoing['set-cookie']
    if (outgoing.location) outgoing.location = rewrittenLocation(outgoing.location, route, origin)
    if (inbound.statusCode === 200 && outgoing['content-type']?.startsWith('text/html') &&
        request.method !== 'HEAD') {
      const chunks = []
      let size = 0
      inbound.on('data', (chunk) => {
        size += chunk.length
        if (size > 1024 * 1024) {
          inbound.destroy()
          writeUnavailable(response)
        } else {
          chunks.push(chunk)
        }
      })
      inbound.on('end', () => {
        if (!gate.current(session) || inbound.destroyed && !inbound.complete) return
        const source = Buffer.concat(chunks).toString('utf8')
        if (!/<head(?:\s[^>]*)?>/i.test(source)) {
          writeUnavailable(response)
          return
        }
        const html = Buffer.from(source.replace(/<head(?:\s[^>]*)?>/i, (head) => head + marker))
        delete outgoing['transfer-encoding']
        // Why: Node sends this and the new Content-Length as two headers, which browsers reject.
        delete outgoing['content-length']
        delete outgoing.etag
        delete outgoing['last-modified']
        response.writeHead(200, {
          ...outgoing, ...noStore, 'Content-Length': html.length
        })
        response.end(html)
      })
    } else {
      response.writeHead(inbound.statusCode, outgoing)
      inbound.pipe(response)
    }
    inbound.on('error', () => writeUnavailable(response))
  })
  const untrack = gate.track(session, () => {
    outbound.destroy()
    response.destroy()
  })
  response.once('close', () => {
    untrack()
    outbound.destroy()
  })
  outbound.once('error', () => writeUnavailable(response))
  request.pipe(outbound)
}

function forwardUpgrade(request, socket, head, path, route, gate, session) {
  // Pause the browser stream until the authenticated loopback request is ready to forward.
  socket.pause()
  const target = connect({ host: loopback, port: route.port })
  const close = () => {
    socket.destroy()
    target.destroy()
  }
  const untrack = gate.track(session, close)
  socket.on('close', () => {
    untrack()
    target.destroy()
  })
  socket.on('error', close)
  target.on('error', close)
  target.on('close', close)
  target.once('connect', () => {
    if (!gate.current(session)) {
      close()
      return
    }
    const headers = forwardHeaders(request, route, gate, { upgrade: true })
    const serialized = Object.entries(headers).flatMap(([key, value]) =>
      (Array.isArray(value) ? value : [value]).map((entry) => key + ': ' + entry)
    )
    target.write(['GET ' + path.pathname + path.search + ' HTTP/1.1', ...serialized, '', ''].join('\r\n'))
    if (head.length) target.write(head)
    socket.pipe(target).pipe(socket)
  })
}

export async function startChristopherGateway({
  port, runtime, crmFetch, standardUrl, buildGate = createCrmSessionGate
}) {
  const marker = markers(standardUrl)
  let publicOrigin
  let gate
  const server = createServer((request, response) => {
    void serve(request, response).catch(() => writeUnavailable(response))
  })

  async function serve(request, response) {
    if (!isTrustedRequest(request, publicOrigin)) {
      response.writeHead(403, noStore).end()
      return
    }
    const path = new URL(request.url ?? '/', publicOrigin)
    if (path.origin !== publicOrigin.origin ||
        (!['GET', 'HEAD'].includes(request.method) && !hasSameOrigin(request, publicOrigin))) {
      response.writeHead(403, noStore).end()
      return
    }
    if (await gate.handleAuthRoute(request, response)) return

    const verdict = await gate.authorize(request)
    if (verdict.status !== 200) {
      gate.deny(request, response, verdict.status)
      return
    }
    const session = verdict.session
    if (path.pathname === '/orca-auth/profile' && ['GET', 'HEAD'].includes(request.method)) {
      gate.showProfile(request, response, session)
      return
    }
    if (path.pathname === '/orca-session' && ['GET', 'HEAD'].includes(request.method)) {
      gate.showSession(request, response, session)
      return
    }
    if (path.pathname === '/orca-connect') {
      if (request.method !== 'POST' || request.url !== '/orca-connect' ||
          !hasSameOrigin(request, publicOrigin) ||
          !request.headers['content-type']?.startsWith('application/json')) {
        response.writeHead(403, noStore).end()
        return
      }
      request.resume()
      const pairing = await runtime.pair(session)
      if (!gate.current(session) || !runtime.owns(session)) {
        response.writeHead(401, noStore).end()
        return
      }
      response.writeHead(200, { ...noStore, 'Content-Type': 'application/json; charset=utf-8' })
      response.end(JSON.stringify({ pairing }))
      return
    }

    const route = await runtime.route(session)
    if (!gate.current(session) || !runtime.owns(session)) {
      gate.deny(request, response, 401)
      return
    }
    forwardHttp(request, response, path, route, gate, session, publicOrigin, marker)
  }

  async function upgrade(request, socket, head) {
    if (!isTrustedRequest(request, publicOrigin) || !hasSameOrigin(request, publicOrigin) ||
        request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket') {
      denyUpgrade(socket)
      return
    }
    socket.pause()
    const path = new URL(request.url ?? '/', publicOrigin)
    if (path.origin !== publicOrigin.origin) {
      denyUpgrade(socket)
      return
    }
    const verdict = await gate.authorize(request, true)
    if (verdict.status !== 200) {
      denyUpgrade(socket, verdict.status)
      return
    }
    const route = await runtime.route(verdict.session)
    if (!gate.current(verdict.session) || !runtime.owns(verdict.session) || socket.destroyed) {
      denyUpgrade(socket, 401)
      return
    }
    forwardUpgrade(request, socket, head, path, route, gate, verdict.session)
  }

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy())
    void upgrade(request, socket, head).catch(() => denyUpgrade(socket, 503))
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, loopback, () => {
      server.removeListener('error', reject)
      publicOrigin = new URL('http://' + loopback + ':' + server.address().port)
      try {
        gate = buildGate({
          publicOrigin: publicOrigin.origin,
          loopbackChristopher: true,
          ...(standardUrl === undefined ? {} : { exitLink: { href: standardUrl, label: 'Back to standard Orca' } }),
          onRevoked: (session) => runtime.revoke(session),
          ...(crmFetch === undefined ? {} : { crmFetch })
        })
        runtime.configure({ frontPort: server.address().port, current: gate.current })
        resolve()
      } catch (error) {
        server.close()
        reject(error)
      }
    })
  })

  return {
    port: server.address().port,
    close() {
      gate.close()
      server.closeAllConnections()
      server.close()
    }
  }
}
