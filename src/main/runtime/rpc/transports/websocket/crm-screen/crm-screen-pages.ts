// Why: what a person sees when the CRM screens cannot open is said in plain words, and says that Orca itself is fine.
import { randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { brandText } from '../../../../../../shared/app-brand/app-brand'

export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {}
): void {
  const text = JSON.stringify(body)
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extra
  })
  response.end(text)
}

export function sendScript(
  request: IncomingMessage,
  response: ServerResponse,
  source: string
): void {
  const bytes = Buffer.from(source, 'utf8')
  response.writeHead(200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Content-Length': bytes.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN'
  })
  response.end(request.method === 'HEAD' ? undefined : bytes)
}

export type ScreenProblem = 'not-installed' | 'settings' | 'cannot-start' | 'sign-in'

const MESSAGES: Record<ScreenProblem, { title: string; text: string }> = {
  'not-installed': {
    title: 'The CRM screens are not installed on this computer',
    text: 'Orca and your chats work as usual. Ask the person who looks after this computer to install the CRM screens.'
  },
  settings: {
    title: 'The CRM screens are not set up correctly',
    text: 'Orca and your chats work as usual. Ask the person who looks after this computer to check the CRM screens settings.'
  },
  'cannot-start': {
    title: 'The CRM screens could not start',
    text: 'Orca and your chats work as usual. Try again in a moment.'
  },
  'sign-in': {
    title: 'Sign in to open the CRM',
    text: 'Sign in to Orca first. The CRM opens with the same sign-in.'
  }
}

export const CRM_UNREACHABLE_TEXT = brandText(
  "The CRM can't be reached right now. Orca and your chats work as usual. Try again in a moment."
)

/** The whole message in one string, for the calls and the status answer. */
export function problemText(problem: ScreenProblem): string {
  return brandText(`${MESSAGES[problem].title}. ${MESSAGES[problem].text}`)
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function wantsHtml(request: IncomingMessage): boolean {
  const dest = request.headers['sec-fetch-dest']
  if (dest === 'document' || dest === 'iframe') {
    return true
  }
  return dest === undefined && (request.headers.accept ?? '').includes('text/html')
}

/** A small page for the CRM frame (or the tab) with the message and a way to try again. No script. */
export function sendProblemPage(
  request: IncomingMessage,
  response: ServerResponse,
  problem: ScreenProblem,
  status = 503
): void {
  const { title } = MESSAGES[problem]
  const text = brandText(MESSAGES[problem].text)
  const nonce = randomBytes(16).toString('base64')
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CRM</title><style nonce="${nonce}">:root{color-scheme:light dark}html,body{margin:0;height:100%}body{display:grid;place-content:center;text-align:center;gap:.75rem;padding:1rem;font:.9rem system-ui,sans-serif}h1{font-size:1rem;margin:0}p{margin:0;max-width:34rem}a{color:inherit}</style></head><body><main role="alert"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(text)}</p><p><a href="">Try again</a></p></main></body></html>`
  const bytes = Buffer.from(body, 'utf8')
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': bytes.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`
  })
  response.end(request.method === 'HEAD' ? undefined : bytes)
}

/**
 * Turns an empty 502/503/504 that the shared CRM page server writes (the CRM helper stopped or did not answer) into the same
 * plain page, for requests that ask for a page. Anything else passes through untouched.
 */
export function plainFailures(request: IncomingMessage, response: ServerResponse): void {
  if (!wantsHtml(request)) {
    return
  }
  const writeHead = response.writeHead.bind(response) as (...args: unknown[]) => ServerResponse
  response.writeHead = ((status: number, ...rest: unknown[]) => {
    if ((status === 502 || status === 503 || status === 504) && !response.headersSent) {
      response.writeHead = writeHead as typeof response.writeHead
      const end = response.end.bind(response) as (...args: unknown[]) => ServerResponse
      response.end = (() => {
        response.end = end as typeof response.end
        sendProblemPage(request, response, 'cannot-start')
        return response
      }) as typeof response.end
      return response
    }
    return writeHead(status, ...rest)
  }) as typeof response.writeHead
}

/**
 * Runs in the CRM pages. When the CRM does not answer a call, says so in a bar at the top of the page; the bar goes when a
 * later call works. It reads only status codes, never a body, a header or a credential.
 */
export const NOTICE_SCRIPT = `(function () {
  var TEXT = ${JSON.stringify(CRM_UNREACHABLE_TEXT)}
  var bar = null
  function show() {
    if (bar || !document.body) return
    bar = document.createElement('div')
    bar.setAttribute('role', 'status')
    bar.setAttribute('data-orca-crm-notice', '')
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:.5rem 1rem;font:.85rem system-ui,sans-serif;text-align:center;background:#fef3c7;color:#451a03;border-bottom:1px solid #f59e0b'
    bar.textContent = TEXT + ' '
    var again = document.createElement('a')
    again.href = ''
    again.textContent = 'Try again'
    again.style.color = 'inherit'
    bar.appendChild(again)
    document.body.appendChild(bar)
  }
  function hide() {
    if (bar) { bar.remove(); bar = null }
  }
  function watch(url, status) {
    var at
    try { at = new URL(url, location.href) } catch (e) { return }
    if (at.origin !== location.origin || at.pathname.indexOf('/sam-crm/api/') !== 0) return
    if (status === 502 || status === 503 || status === 504) show()
    else if (status > 0) hide()
  }
  var nativeFetch = window.fetch
  window.fetch = function (input, init) {
    var url = typeof input === 'string' || input instanceof URL ? String(input) : input.url
    return nativeFetch.call(this, input, init).then(function (response) {
      watch(url, response.status)
      return response
    }, function (error) {
      throw error
    })
  }
  var open = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (method, url) {
    var request = this
    request.addEventListener('loadend', function () { watch(String(url), request.status) })
    return open.apply(this, arguments)
  }
})()
`
