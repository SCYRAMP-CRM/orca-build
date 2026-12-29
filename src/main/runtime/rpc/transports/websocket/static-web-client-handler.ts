import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { basename, extname, isAbsolute, posix, relative, resolve } from 'node:path'
import { readBundledWebClientFiles } from '../../../../../shared/web-client/bundled-web-client-manifest'
import {
  APP_FLAVOR_ENV_NAME,
  APP_FLAVOR_META_NAME,
  appNameForFlavor,
  parseAppFlavor,
  type AppFlavor
} from '../../../../../shared/app-brand/app-brand'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../../../../shared/workspace-layout/layout-owner-switch'
import { LAYOUT_OWNER_META_NAME } from '../../../../../shared/workspace-layout/layout-owner-startup'

const STATIC_WEB_ALLOWED_PATHS = new Set(['/web-index.html'])
const STATIC_WEB_ALLOWED_PREFIXES = ['/assets/', '/cmaps/', '/standard_fonts/', '/wasm/']
const STATIC_WEB_CONTENT_TYPES = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml; charset=utf-8'],
  ['.wasm', 'application/wasm'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2']
])

export type WebClientRequestHandler = (
  request: IncomingMessage,
  response: ServerResponse
) => boolean

export type WebClientService = { root: string; handleRequest?: WebClientRequestHandler }

/** A server without a web client still answers plain HTTP, so callers fail fast instead of hanging. */
export const answerWithoutWebClient: RequestListener = (_request, response) => {
  writeHttpStatus(response, 404)
}

export function createWebClientServiceHandler(service?: WebClientService): RequestListener {
  if (!service) {
    return answerWithoutWebClient
  }
  const serveStatic = createStaticWebClientHandler(service.root)
  const handleRequest = service.handleRequest
  return (request, response) => {
    if (!handleRequest?.(request, response)) {
      serveStatic(request, response)
    }
  }
}

export function createStaticWebClientHandler(staticRoot: string): RequestListener {
  const resolvedRoot = resolve(staticRoot)
  const manifest = readBundledWebClientFiles(resolvedRoot).catch((error: unknown) => {
    console.warn('[ws-transport] browser client disabled:', String(error))
    return null
  })
  return (request, response) => {
    void manifest.then((files) => {
      if (files === null || (basename(resolvedRoot) === 'renderer' && !files)) {
        answerWithoutWebClient(request, response)
        return
      }
      return handleStaticRequest(resolvedRoot, files, request, response)
    })
  }
}

async function handleStaticRequest(
  staticRoot: string,
  files: ReadonlySet<string> | undefined,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  if (response.destroyed) {
    return
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD')
    writeHttpStatus(response, 405)
    return
  }

  const pathname = parseStaticPathname(request.url)
  if (!pathname) {
    writeHttpStatus(response, 400)
    return
  }
  if (!isAllowedStaticWebPath(pathname) || (files && !files.has(pathname.slice(1)))) {
    writeHttpStatus(response, 404)
    return
  }

  const absolutePath = resolve(staticRoot, pathname.slice(1))
  const relativePath = relative(staticRoot, absolutePath)
  if (relativePath === '' || relativePath.startsWith('..') || isAbsolute(relativePath)) {
    writeHttpStatus(response, 404)
    return
  }

  let fileStat
  try {
    fileStat = await stat(absolutePath)
  } catch {
    writeHttpStatus(response, 404)
    return
  }
  if (response.destroyed) {
    return
  }
  if (!fileStat.isFile()) {
    writeHttpStatus(response, 404)
    return
  }

  const flavor = parseAppFlavor(process.env[APP_FLAVOR_ENV_NAME])
  // The browser client draws with its serving host's layout path and learns which app it is (Dev or Build) from the page it
  // was served in; it has no other way to learn either before its modules run.
  if ((ORCA_LAYOUT_OWNER_IS_MAIN || flavor !== null) && pathname === '/web-index.html') {
    await sendWebIndex(absolutePath, request, response, flavor)
    return
  }
  // The installed web app carries the full name of the running app, the same one the page shows.
  if (flavor !== null && extname(absolutePath) === '.webmanifest') {
    await sendWebManifest(absolutePath, request, response, flavor)
    return
  }

  response.statusCode = 200
  response.setHeader(
    'Content-Type',
    STATIC_WEB_CONTENT_TYPES.get(extname(absolutePath)) ?? 'application/octet-stream'
  )
  response.setHeader('Content-Length', fileStat.size)
  response.setHeader(
    'Cache-Control',
    pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  )
  if (request.method === 'HEAD') {
    response.end()
    return
  }

  const stream = createReadStream(absolutePath)
  const stopReading = (): void => {
    stream.destroy()
  }
  response.once('close', stopReading)
  response.once('error', stopReading)
  stream.once('close', () => {
    response.off('close', stopReading)
    response.off('error', stopReading)
  })
  stream.on('error', () => {
    if (response.destroyed) {
      return
    }
    if (!response.headersSent) {
      response.setHeader('Content-Length', 0)
      response.setHeader('Cache-Control', 'no-store')
      writeHttpStatus(response, 500)
      return
    }
    response.destroy()
  })
  stream.pipe(response)
}

/** The page, with the layout owner and the app flavor put in by the host, and the tab title and home-screen name set to the full name. */
export function stampWebIndex(html: string, flavor: AppFlavor | null): string {
  let stamped = html
  if (flavor !== null) {
    const name = appNameForFlavor(flavor)
    stamped = stamped
      .replace(/<title>[^<]*<\/title>/, () => `<title>${name}</title>`)
      .replace(
        /(<meta name="apple-mobile-web-app-title" content=")[^"]*(")/,
        (_whole, open: string, close: string) => `${open}${name}${close}`
      )
  }
  const metas =
    (ORCA_LAYOUT_OWNER_IS_MAIN ? `<meta name="${LAYOUT_OWNER_META_NAME}" content="main" />` : '') +
    (flavor !== null ? `<meta name="${APP_FLAVOR_META_NAME}" content="${flavor}" />` : '')
  return stamped.includes('<head>') ? stamped.replace('<head>', `<head>${metas}`) : metas + stamped
}

async function sendWebIndex(
  absolutePath: string,
  request: IncomingMessage,
  response: ServerResponse,
  flavor: AppFlavor | null
): Promise<void> {
  let html: string
  try {
    html = await readFile(absolutePath, 'utf8')
  } catch {
    writeHttpStatus(response, 500)
    return
  }
  const body = Buffer.from(stampWebIndex(html, flavor))
  if (response.destroyed) {
    return
  }
  response.statusCode = 200
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.setHeader('Content-Length', body.byteLength)
  response.setHeader('Cache-Control', 'no-cache')
  response.end(request.method === 'HEAD' ? undefined : body)
}

export function nameWebManifest(manifestJson: string, flavor: AppFlavor): string {
  const manifest = JSON.parse(manifestJson) as Record<string, unknown>
  const name = appNameForFlavor(flavor)
  return JSON.stringify({ ...manifest, name, short_name: name }, null, 2) + '\n'
}

async function sendWebManifest(
  absolutePath: string,
  request: IncomingMessage,
  response: ServerResponse,
  flavor: AppFlavor
): Promise<void> {
  let body: Buffer
  try {
    body = Buffer.from(nameWebManifest(await readFile(absolutePath, 'utf8'), flavor))
  } catch {
    writeHttpStatus(response, 500)
    return
  }
  if (response.destroyed) {
    return
  }
  response.statusCode = 200
  response.setHeader('Content-Type', 'application/manifest+json; charset=utf-8')
  response.setHeader('Content-Length', body.byteLength)
  response.setHeader('Cache-Control', 'no-cache')
  response.end(request.method === 'HEAD' ? undefined : body)
}

function parseStaticPathname(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return '/web-index.html'
  }
  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(rawUrl, 'http://127.0.0.1').pathname)
  } catch {
    return null
  }
  // Why exact: `/`, `/orca`, `/files` and `/accounts` are client routes of the one bundled page; nothing else falls back to
  // it. (`/accounts` is the Accounts page of the signed-in owner.)
  if (
    pathname === '/' ||
    pathname === '/index.html' ||
    pathname === '/orca' ||
    pathname === '/files' ||
    pathname === '/accounts'
  ) {
    return '/web-index.html'
  }
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').includes('..')) {
    return null
  }
  if (posix.normalize(pathname) !== pathname) {
    return null
  }
  return mapProxyPrefixedStaticPathname(pathname)
}

function mapProxyPrefixedStaticPathname(pathname: string): string {
  if (pathname === '/web-index.html' || pathname.endsWith('/web-index.html')) {
    return '/web-index.html'
  }
  const prefixIndex = STATIC_WEB_ALLOWED_PREFIXES.reduce(
    (deepest, prefix) => Math.max(deepest, pathname.indexOf(prefix)),
    -1
  )
  if (prefixIndex !== -1) {
    // Proxies may forward an external prefix; serve only the bundled assets subtree after it.
    return pathname.slice(prefixIndex)
  }
  return pathname
}

function isAllowedStaticWebPath(pathname: string): boolean {
  return (
    STATIC_WEB_ALLOWED_PATHS.has(pathname) ||
    STATIC_WEB_ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  )
}

function writeHttpStatus(response: ServerResponse, statusCode: number): void {
  if (response.destroyed) {
    return
  }
  response.statusCode = statusCode
  response.end()
}
