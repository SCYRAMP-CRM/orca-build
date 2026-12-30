import { Refusal } from './files-crm.mjs'

// Where file bytes come from and go to.
//
// WRITING: a new version's bytes go to the CRM's Google Drive, the way the CRM's own upload does it (the CRM hands a short
// grant to people it allows to upload; the bytes go to Drive; the CRM keeps the address).
//
// READING: the CRM keeps an ADDRESS per file and per older version. Two kinds are opened here directly, so there is no size
// limit and no file-name problem:
//   - Google Drive links (drive.google.com/file/d/<id>/view, /open?id=, /uc?id=),
//   - Backblaze B2 links (a public bucket address on a backblazeb2.com host, over https).
// Any other stored address is NEVER fetched from here: the CRM's own route is asked instead (for the current copy), and an
// older version at such an address cannot be downloaded. Every hop of a redirect is checked against the same host rules.
// Tests point the two stores at local stand-ins with options (never the real ones).

const GOOGLE_API = 'https://www.googleapis.com'
const GOOGLE_VIEW = 'https://drive.google.com'
const DRIVE_ID = /^[\w-]{1,160}$/
const DRIVE_FILE_ID = /^[\w-]{20,160}$/
// Hosts a Drive download may pass through. Nothing else is followed.
const GOOGLE_HOSTS =
  /^(?:drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com|[a-z0-9-]+\.googleusercontent\.com)$/
// Backblaze B2 public addresses: s3.<region>.backblazeb2.com/<bucket>/<key>, <bucket>.s3.<region>.backblazeb2.com/<key>,
// f<nnn>.backblazeb2.com/file/<bucket>/<key>.
const B2_HOST = /^(?:[a-z0-9][a-z0-9-]{1,62}\.)?(?:s3\.[a-z0-9-]{2,30}|f\d{3,4})\.backblazeb2\.com$/
const MAX_HOPS = 4
export const MAX_SAVE_BYTES = 256 * 1024 * 1024

function testOrigin(value) {
  const url = new URL(value)
  return url.origin === value && (url.protocol === 'https:' || url.hostname === '127.0.0.1')
}

export function createStore({
  apiOrigin = GOOGLE_API,
  viewOrigin = GOOGLE_VIEW,
  b2TestOrigin = null
} = {}) {
  for (const origin of [apiOrigin, viewOrigin, ...(b2TestOrigin ? [b2TestOrigin] : [])]) {
    if (!testOrigin(origin)) {
      throw new Error('Storage origins must be exact https origins (http only on 127.0.0.1)')
    }
  }
  const test = apiOrigin !== GOOGLE_API || viewOrigin !== GOOGLE_VIEW || Boolean(b2TestOrigin)
  const files = `${apiOrigin}/drive/v3/files`
  const upload = `${apiOrigin}/upload/drive/v3/files`
  const unavailable = () =>
    new Refusal(503, 'storage_unavailable', 'The file storage cannot be reached right now.')

  async function folder(parent, name, headers, signal) {
    const escaped = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const q = `trashed=false and mimeType='application/vnd.google-apps.folder' and name='${escaped}' and '${parent}' in parents`
    const found = await fetch(
      `${files}?${new URLSearchParams({ q, fields: 'files(id)', pageSize: '1' })}`,
      { headers, signal, redirect: 'error' }
    )
    if (!found.ok) {
      throw unavailable()
    }
    const existing = (await found.json()).files?.[0]?.id
    if (DRIVE_ID.test(existing ?? '')) {
      return existing
    }
    const made = await fetch(`${files}?fields=id`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parent]
      }),
      signal,
      redirect: 'error'
    })
    const id = made.ok ? (await made.json()).id : ''
    if (!DRIVE_ID.test(id ?? '')) {
      throw unavailable()
    }
    return id
  }

  /** What kind of address this is and where to fetch it from, or null when it is not one this store reads. */
  function sourceOf(address) {
    let url
    try {
      url = new URL(address)
    } catch {
      return null
    }
    if (url.username || url.password) {
      return null
    }
    if (url.origin === GOOGLE_VIEW) {
      const id =
        /^\/file\/d\/([\w-]{20,160})(?:\/(?:view|preview))?\/?$/.exec(url.pathname)?.[1] ??
        (url.pathname === '/open' || url.pathname === '/uc' ? url.searchParams.get('id') : null)
      return id && DRIVE_FILE_ID.test(id)
        ? {
            kind: 'drive',
            url: `${GOOGLE_VIEW}/uc?${new URLSearchParams({ export: 'download', id })}`
          }
        : null
    }
    if (test && url.origin === viewOrigin && /^\/file\/[\w-]{1,160}$/.test(url.pathname)) {
      return { kind: 'drive', url: `${apiOrigin}${url.pathname}` }
    }
    if (
      url.protocol === 'https:' &&
      !url.port &&
      B2_HOST.test(url.hostname) &&
      url.pathname.length > 3 &&
      !url.pathname.includes('..')
    ) {
      return { kind: 'b2', url: `${url.origin}${url.pathname}` }
    }
    if (b2TestOrigin && url.origin === b2TestOrigin && url.pathname.length > 3) {
      return { kind: 'b2', url: `${b2TestOrigin}${url.pathname}` }
    }
    return null
  }

  const hostOk = (kind, url) =>
    kind === 'drive'
      ? (url.protocol === 'https:' && GOOGLE_HOSTS.test(url.hostname) && !url.port) ||
        (test && url.origin === apiOrigin)
      : (url.protocol === 'https:' && B2_HOST.test(url.hostname) && !url.port) ||
        (b2TestOrigin !== null && url.origin === b2TestOrigin)

  return {
    test,
    /**
     * Puts `body` (a readable stream of exactly `size` bytes) in the drive. Returns what the CRM keeps for the file.
     * `crm.driveToken()` is the CRM's yes or no to this person uploading.
     */
    async put({ crm, organizationId, name, mime, size, body, signal }) {
      if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_SAVE_BYTES) {
        throw new Refusal(413, 'too_large', 'This file is too large to save here.')
      }
      // The CRM's grant is its yes or no (403 passes on as it is); a failure to get one means the storage side is down.
      const grant = await crm.driveToken().catch((error) => {
        throw error instanceof Refusal && error.status === 503 ? unavailable() : error
      })
      const { accessToken, folderId, makePublic } = grant ?? {}
      if (typeof accessToken !== 'string' || (folderId && !DRIVE_ID.test(folderId))) {
        throw unavailable()
      }
      const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
      const now = new Date()
      const key = [
        'server-sided-s3',
        organizationId,
        String(now.getFullYear()),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
        `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${name.replace(/[\\/]/g, '_')}`
      ]
      let parent = folderId || 'root'
      try {
        for (const part of key.slice(0, 5)) {
          parent = await folder(parent, part, headers, signal)
        }
        const leaf = key[5]
        const init = await fetch(`${upload}?uploadType=resumable&fields=id`, {
          method: 'POST',
          headers: {
            ...headers,
            'X-Upload-Content-Type': mime,
            'X-Upload-Content-Length': String(size)
          },
          // Drive wants a Latin-1-safe header only; the name travels in the JSON body.
          body: JSON.stringify({
            name: leaf,
            mimeType: mime,
            parents: [parent],
            appProperties: { path: key.join('/') }
          }),
          signal,
          redirect: 'error'
        })
        if (!init.ok) {
          throw unavailable()
        }
        const target = new URL(init.headers.get('location') ?? '')
        if (
          target.origin !== apiOrigin ||
          target.pathname !== '/upload/drive/v3/files' ||
          target.username ||
          target.password ||
          !target.searchParams.has('upload_id')
        ) {
          throw unavailable()
        }
        const sent = await fetch(target, {
          method: 'PUT',
          headers: { 'Content-Type': mime, 'Content-Length': String(size) },
          body,
          duplex: 'half',
          signal,
          redirect: 'error'
        })
        const id = sent.ok ? (await sent.json()).id : ''
        if (!DRIVE_ID.test(id ?? '')) {
          throw unavailable()
        }
        if (makePublic === true) {
          await fetch(`${files}/${id}/permissions`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ role: 'reader', type: 'anyone' }),
            signal,
            redirect: 'error'
          })
            .then((r) => r.body?.cancel())
            .catch(() => {})
        }
        return {
          key: key.join('/'),
          url: test ? `${viewOrigin}/file/${id}` : `${viewOrigin}/file/d/${id}/view`
        }
      } catch (error) {
        if (error instanceof Refusal) {
          throw error
        }
        throw unavailable()
      }
    },
    /** True when this address is one the store reads itself (a Drive or B2 link). */
    holds: (address) => sourceOf(address) !== null,
    kindOf: (address) => sourceOf(address)?.kind ?? null,
    /**
     * Opens a stored address and returns the Response (a stream). Only Drive and B2 addresses are fetched, every redirect
     * hop is checked, and a web page where a file should be (Drive's "cannot scan this file" page) is refused.
     */
    async open(address, signal, { allowPage = false, range = undefined } = {}) {
      const first = sourceOf(address)
      if (!first) {
        throw new Refusal(404, 'not_found', 'This copy cannot be downloaded here.')
      }
      let next = first.url
      let response = null
      for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
        try {
          response = await fetch(next, {
            signal,
            redirect: 'manual',
            ...(range ? { headers: { Range: range } } : {})
          })
        } catch {
          throw unavailable()
        }
        if (response.status >= 300 && response.status < 400) {
          await response.body?.cancel().catch(() => {})
          let target
          try {
            target = new URL(response.headers.get('location') ?? '', next)
          } catch {
            throw unavailable()
          }
          if (!hostOk(first.kind, target) || target.username || target.password) {
            throw new Refusal(404, 'not_found', 'This copy cannot be downloaded here.')
          }
          next = target.href
          response = null
          continue
        }
        break
      }
      if (!response) {
        throw unavailable()
      }
      if (response.status === 416) {
        await response.body?.cancel().catch(() => {})
        throw new Refusal(416, 'range_not_satisfiable', 'That part of the file does not exist.')
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {})
        throw new Refusal(404, 'not_found', 'This copy cannot be found in storage.')
      }
      if (
        !allowPage &&
        first.kind === 'drive' &&
        /^text\/html/i.test(response.headers.get('content-type') ?? '')
      ) {
        await response.body.cancel().catch(() => {})
        throw new Refusal(
          502,
          'storage_page',
          'Google Drive answered with a web page instead of the file (this happens with very large files). Open it from the CRM.'
        )
      }
      return response
    }
  }
}
