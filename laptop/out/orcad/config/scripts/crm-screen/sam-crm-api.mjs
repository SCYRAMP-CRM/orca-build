import { pipeline } from 'node:stream/promises'
import { SAM_CRM_API } from './sam-crm-paths.mjs'
import { uploadSamCrmFile } from './sam-crm-upload.mjs'
import { APP_DEV_NAME } from '../app-brand/app-brand.mjs'

const RESPONSE_HEADERS = ['content-type', 'content-disposition', 'content-range', 'accept-ranges']
const REQUEST_HEADERS = ['accept', 'content-type', 'x-csrf-token', 'range']
const READ_METHODS = new Set(['GET', 'HEAD'])
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const ORG_MODULES = new Set(
  (
    'ai attendance bank-accounts bank-statements branches bucket clients codebases companies contacts ' +
    'correspondences correspondence-types custom-fields custom-field-values departments discussion-posts discussions ' +
    'documents email-accounts f favourites file-folder-depths file-groups files free-draws goal-labels goal-reports ' +
    'goals hierarchy-access hierarchy-views invoice-builders invoices join kb-groups kb-proposals knowledge-bank leads ' +
    'ledger lms-enquiries marketing-projects marketing-scripts mcp-capability-snapshots mcp-run-executions mcp-runs me ' +
    'members notes people-hierarchies project-groups projects project-shares questions recurring-transactions ' +
    'scopes-of-work service-ideas services sop-execution-nodes sop-executions sop-nodes sop-proposals sops storage task-labels ' +
    'tasks teams transactions user-hierarchy user-layouts users wiki'
  ).split(' ')
)
const SUBSCRIPTION_PAGE_ROUTES = [
  [/^org\/claude-pool\/me$/, READ_METHODS],
  [/^org\/claude-pool\/admin\/overview$/, READ_METHODS],
  [/^org\/claude-pool\/admin\/subscriptions\/[A-Za-z0-9_-]{1,80}$/, new Set(['PATCH'])],
  [/^org\/claude-pool\/admin\/people\/[A-Za-z0-9_-]{1,80}$/, new Set(['PUT'])],
  // The page's add, rename, replace-token and delete of a subscription. Only a subscription's own id (a UUID, so never `mine`):
  // `mine/credential` carries a token, and the caps and the access block stay refused.
  [/^org\/claude-subscriptions$/, new Set(['GET', 'POST'])],
  [/^org\/claude-subscriptions\/[0-9a-fA-F-]{36}$/, new Set(['PATCH', 'DELETE'])]
]
const AUTH_ROUTES = new Map([
  ['me', new Set(['GET', 'HEAD', 'PATCH'])],
  ['me/data-export', READ_METHODS],
  ['me/delete-account', new Set(['DELETE'])],
  ['csrf-token', new Set(['GET'])],
  ['permissions', READ_METHODS],
  ['logout', new Set(['POST'])]
])

function answer(res, status, message, headers) {
  res
    .writeHead(status, {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
      ...headers
    })
    .end(JSON.stringify(message))
}

function upstreamPath(pathname, method) {
  const requested = pathname.slice(SAM_CRM_API.length + 1)
  const path = requested.startsWith('v1/') ? requested.slice(3) : requested
  if (/%(?:25|5c|00)/i.test(path) || path.includes('\\')) {
    return null
  }
  const [group, resource] = path.split('/')
  // Of the CRM's Orca routes only a person's own chat names and their device list (item 93) are passed through.
  if (/^org\/orca\/chat-names(\/computers(\/[0-9a-f-]{36})?)?$/.test(path)) {
    return `/v1/${path}`
  }
  if (/^org\/orca\/devices(\/users|\/[0-9a-f-]{36})?$/.test(path)) {
    return `/v1/${path}`
  }
  // The Subscriptions page (step 5): its own list, the super admin's overview and switches, and the subscription list it edits.
  // Never /leases: that answer carries a subscription's token.
  if (
    SUBSCRIPTION_PAGE_ROUTES.some(([pattern, methods]) => pattern.test(path) && methods.has(method))
  ) {
    return `/v1/${path}`
  }
  if (group === 'org' && (ORG_MODULES.has(resource) || (path === 'org' && method === 'POST'))) {
    return `/v1/${path}`
  }
  if (group === 'auth' && AUTH_ROUTES.get(path.slice(5))?.has(method)) {
    return `/v1/${path}`
  }
  if (path === 'user/username' && READ_METHODS.has(method)) {
    return '/v1/user/username'
  }
  return null
}

export function createSamCrmApi({ gate, publicOrigin, originOf = () => publicOrigin }) {
  return async (req, res, url, session) => {
    const method = req.method
    const reading = READ_METHODS.has(method)
    if (!reading && !WRITE_METHODS.has(method)) {
      answer(res, 405, { error: 'Method not allowed' })
      return
    }
    if (
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (!reading && req.headers.origin !== originOf(req))
    ) {
      answer(res, 403, { error: 'CRM requests require the Dev origin' })
      return
    }

    const path = upstreamPath(url.pathname, method)
    const upload = url.pathname === `${SAM_CRM_API}/upload` && method === 'POST'
    if (!path && !upload) {
      answer(res, 404, { error: `CRM endpoint unavailable in ${APP_DEV_NAME}` })
      return
    }
    if (path === '/v1/auth/logout') {
      answer(res, 200, { ok: true }, await gate.endFrontendSession(session))
      return
    }
    if (!reading && !(await gate.validFrontendCsrf(session, req.headers['x-csrf-token']))) {
      answer(res, 403, { error: 'Invalid CSRF token' })
      return
    }
    if (path === '/v1/auth/csrf-token') {
      const csrfToken = await gate.frontendCsrf(session)
      answer(
        res,
        csrfToken ? 200 : 503,
        csrfToken ? { csrfToken } : { error: 'CRM session unavailable' }
      )
      return
    }

    const controller = new AbortController()
    const close = () => controller.abort()
    const untrack = gate.track(session, close)
    res.once('close', close)
    try {
      if (upload) {
        const result = await uploadSamCrmFile(req, gate, session, controller.signal)
        answer(res, result.status, result.body)
        return
      }
      const length = req.headers['content-length']
      const hasBody = !reading && (Number(length) > 0 || req.headers['transfer-encoding'])
      if (hasBody && (!length || Number(length) > 1024 * 1024)) {
        answer(res, 413, { error: 'CRM request body exceeds its limit' })
        return
      }
      const headers = new Headers()
      if (hasBody) {
        headers.set('content-length', length)
      }
      for (const name of REQUEST_HEADERS) {
        if (typeof req.headers[name] === 'string') {
          headers.set(name, req.headers[name])
        }
      }
      const result = await gate.requestFrontend(session, path + url.search, {
        method,
        headers,
        ...(hasBody ? { body: req, duplex: 'half' } : {}),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)])
      })
      const outgoing = {
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff'
      }
      for (const name of RESPONSE_HEADERS) {
        const value = result.headers.get(name)
        if (value) {
          outgoing[name] = value
        }
      }
      if (/^(text\/html|application\/xhtml\+xml)(;|$)/i.test(outgoing['content-type'] ?? '')) {
        outgoing['content-disposition'] = 'attachment'
      }
      res.writeHead(result.status, outgoing)
      if (method === 'HEAD' || !result.body) {
        res.end()
      } else {
        await pipeline(result.body, res)
      }
    } catch {
      if (!res.headersSent && !res.destroyed) {
        answer(res, 502, { error: 'CRM service unavailable' })
      } else {
        res.destroy()
      }
    } finally {
      untrack()
    }
  }
}
