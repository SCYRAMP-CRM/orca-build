import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { Readable } from 'node:stream'
import { Refusal, createCrm, validId } from './files-crm.mjs'
import { MAX_SAVE_BYTES } from './files-store.mjs'
import { parseRange, sendCopy } from './files-send.mjs'
import {
  MAX_TEXT_BYTES,
  chain,
  etagOf,
  fileLabel,
  listFolder,
  listProjects,
  loadTree,
  openProject,
  publicFile
} from './files-projects.mjs'

// The Files page's server side, at /orca-files. Only GET and PUT exist here. There is no call that deletes,
// renames or moves a folder or a file: files-crm.mjs does not contain one, and every other method gets 405.
// The CRM is asked on every request (files-crm.mjs asks it with the person's own session) and the project access and the
// edit right are worked out again each time (files-projects.mjs); nothing is remembered between requests except the order
// in which two saves of one file are taken.
// Two switches decide whether this answers at all (files-settings.mjs): the page must be shown, and a save needs "allow
// saving". With either off the server itself refuses, whatever the page does.

const BASE = '/orca-files'
const HEADERS = {
  'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
}
const ETAG = /^"[0-9a-f]{32}"$/
const MIME = /^[\w.+-]+\/[\w.+-]+$/
// A change also needs the second value the page keeps for this sign-in (contract.md, "the second value"): a copied
// cookie alone cannot save. It must be well formed; when the sign-in recorded its hash (session.bindHash) it must match.
const BIND_HEADER = 'x-orca-entry-bind'
const BIND_VALUE = /^[A-Za-z0-9_-]{43}$/
// A download is a plain browser navigation, which cannot carry the second value: the page first asks for a ticket (with the
// second value) for exactly one file and version, and the navigation presents it. A phone's web view hands the same link on to
// the system downloader, which asks again (and may ask again to resume), so a ticket is NOT used up by one request. It belongs
// to the sign-in that asked, to that file and version only, ends 3 minutes after its last use, never lives past 30 minutes and
// serves at most 100 requests. It is never written to a log here.
const TICKET_MS = 3 * 60_000
const TICKET_MAX_MS = 30 * 60_000
const TICKET_MAX_USES = 100
const MAX_TICKETS = 200
const READ_TIMEOUT_MS = 30_000
const BYTES_TIMEOUT_MS = 5 * 60_000

function send(res, status, data, extra) {
  res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json; charset=utf-8', ...extra })
  res.end(JSON.stringify(data))
}

function refuse(res, error) {
  const known = error instanceof Refusal
  send(res, known ? error.status : 503, {
    code: known ? error.code : 'crm_unavailable',
    message: known ? error.message : 'The CRM cannot be reached right now.'
  })
}

// A refused save leaves its body unread: answer first, then let a little of it drain so the answer is not lost to a reset.
function closeAfterAnswer(req, res) {
  res.setHeader('Connection', 'close')
  res.once('finish', () => {
    let drained = 0
    req.on('data', (chunk) => {
      drained += chunk.length
      if (drained > 1024 * 1024) {
        req.destroy()
      }
    })
    req.resume()
    setTimeout(() => req.destroy(), 3000).unref()
  })
}

function bindOk(req, session) {
  const given = req.headers[BIND_HEADER]
  if (typeof given !== 'string' || !BIND_VALUE.test(given)) {
    return false
  }
  if (typeof session.bindHash !== 'string') {
    return true
  }
  const want = Buffer.from(session.bindHash)
  const have = Buffer.from(createHash('sha256').update(given).digest('base64url'))
  return want.length === have.length && timingSafeEqual(want, have)
}

const downloadKey = (url) =>
  [
    url.searchParams.get('mount') ?? '',
    url.searchParams.get('project') ?? '',
    url.searchParams.get('id') ?? '',
    url.searchParams.get('version') || 'current'
  ].join('\u0000')

// The type the download is sent as. The file's own stored type when it is a well-formed one, else a plain octet stream.
// It matters on a phone: Android's downloader renames a file whose extension does not fit the type it was sent as
// (a .txt sent as application/octet-stream is saved as .bin). The page cannot run from it: it is an attachment with a sandbox.
const typeOf = (value) =>
  typeof value === 'string' && MIME.test(value.trim().toLowerCase().split(';')[0])
    ? value.trim().toLowerCase().split(';')[0]
    : 'application/octet-stream'

const looksHtml = (file) =>
  /html/i.test(String(file.fileType ?? '')) || /\.html?$/i.test(String(file.fileName ?? ''))

function attachment(name) {
  const encoded = encodeURIComponent((name || 'File').toWellFormed()).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16)}`
  )
  return `attachment; filename*=UTF-8''${encoded}`
}

export function createFilesRoutes({
  gate,
  publicOrigin,
  originOf = () => publicOrigin,
  mapping,
  store,
  settings
}) {
  const tickets = new Map()
  function issueTicket(session, url) {
    const now = Date.now()
    for (const [id, t] of tickets) {
      if (t.expires < now) {
        tickets.delete(id)
      }
    }
    if (tickets.size >= MAX_TICKETS) {
      throw new Refusal(
        429,
        'busy',
        'Too many downloads were asked for at once. Try again in a moment.'
      )
    }
    const id = randomBytes(24).toString('base64url')
    tickets.set(id, {
      session,
      what: downloadKey(url),
      expires: now + TICKET_MS,
      end: now + TICKET_MAX_MS,
      uses: 0
    })
    return id
  }
  // Good again and again for a few minutes, only for the sign-in that asked for it, only for what it was asked for.
  function acceptTicket(session, url) {
    const found = tickets.get(url.searchParams.get('ticket') ?? '')
    const now = Date.now()
    if (
      !found ||
      found.expires < now ||
      found.end < now ||
      found.uses >= TICKET_MAX_USES ||
      found.session !== session ||
      found.what !== downloadKey(url)
    ) {
      return false
    }
    found.uses += 1
    found.expires = Math.min(now + TICKET_MS, found.end)
    return true
  }
  // Two saves of one file go one after the other, so the second sees what the first did.
  const saving = new Map()
  async function serially(fileId, work) {
    const before = saving.get(fileId) ?? Promise.resolve()
    const mine = before.catch(() => {}).then(work)
    const tail = mine.catch(() => {})
    saving.set(fileId, tail)
    try {
      return await mine
    } finally {
      if (saving.get(fileId) === tail) {
        saving.delete(fileId)
      }
    }
  }

  function mountOf(url) {
    const state = mapping()
    const name = url.searchParams.get('mount') ?? ''
    const mount = state.mounts.find((m) => m.name === name)
    if (!mount) {
      throw new Refusal(404, 'not_found', 'There is no such folder in the mapping.')
    }
    return mount
  }

  async function projectFile(crm, session, url, { edit }) {
    const projectId = url.searchParams.get('project') ?? ''
    const fileId = url.searchParams.get('id') ?? ''
    if (!validId(projectId) || !validId(fileId)) {
      throw new Refusal(400, 'bad_request', 'That address is not valid.')
    }
    // edit: true = must be allowed to change it; 'flag' = also say whether it may be changed; false = reading only.
    const { canEdit } = await openProject(crm, session, projectId, { withEdit: edit !== false })
    if (edit === true && !canEdit) {
      throw new Refusal(403, 'read_only', 'This account may open this file but not change it.')
    }
    const tree = await loadTree(crm, projectId)
    const file = tree.files.get(fileId)
    if (!file) {
      throw new Refusal(404, 'not_found', 'The CRM has no such file in this project.')
    }
    return { file, canEdit, tree, projectId }
  }

  // A Drive or B2 copy is opened straight from its storage (no size limit, any file name). Anything else is asked of the CRM's
  // own file route, which fails for files over about 4 MB and for some file names: that failure is said plainly.
  async function currentBytes(crm, file, signal, range) {
    if (store.holds(file.fileUrl)) {
      try {
        return await store.open(file.fileUrl, signal, { allowPage: looksHtml(file), range })
      } catch (error) {
        if (!(error instanceof Refusal) || error.status === 502) {
          throw error
        }
        // The stored link no longer answers: the CRM may still know a way.
      }
    }
    return crm.raw(file.id, signal)
  }

  // The bytes of the current copy or of an earlier version, with the name they download under.
  async function openCopy(crm, file, wanted, signal, range) {
    if (wanted && wanted !== 'current') {
      const number = Number(wanted)
      const data = await crm.versions(file.id)
      const rows = Array.isArray(data) ? data : data?.versions
      const row = Array.isArray(rows) ? rows.find((v) => v?.versionNumber === number) : null
      if (!Number.isInteger(number) || !row || typeof row.fileUrl !== 'string') {
        throw new Refusal(404, 'not_found', 'The CRM has no such version of this file.')
      }
      const upstream = await store.open(row.fileUrl, signal, {
        allowPage: /\.html?$/i.test(String(row.fileName ?? '')),
        range
      })
      return {
        upstream,
        name:
          String(row.fileName ?? '')
            .trim()
            .slice(0, 512) || fileLabel(file),
        type: typeOf(row.fileType ?? file.fileType)
      }
    }
    return {
      upstream: await currentBytes(crm, file, signal, range),
      name: fileLabel(file),
      type: typeOf(file.fileType)
    }
  }

  async function readText(crm, file, signal) {
    if (Number.isFinite(file.fileSize) && file.fileSize > MAX_TEXT_BYTES) {
      throw new Refusal(
        413,
        'too_large',
        'This file is too large to edit on the page. Download it, change it, and put the copy back.'
      )
    }
    const raw = await currentBytes(crm, file, signal)
    const chunks = []
    let total = 0
    for await (const chunk of Readable.fromWeb(raw.body)) {
      total += chunk.length
      if (total > MAX_TEXT_BYTES) {
        throw new Refusal(
          413,
          'too_large',
          'This file is too large to edit on the page. Download it, change it, and put the copy back.'
        )
      }
      chunks.push(chunk)
    }
    const bytes = Buffer.concat(chunks)
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      if (text.includes('\u0000')) {
        throw new Error('binary')
      }
      return text
    } catch {
      throw new Refusal(
        415,
        'not_text',
        'This file is not plain text. Download it, change it, and put the copy back.'
      )
    }
  }

  async function save(req, res, session, crm, url, signal) {
    if (!settings().saving) {
      throw new Refusal(
        403,
        'saving_off',
        'Saving is turned off on this computer. Nothing was changed.'
      )
    }
    const match = req.headers['if-match']
    if (typeof match !== 'string' || !ETAG.test(match)) {
      throw new Refusal(428, 'bad_request', 'The page must say which version it started from.')
    }
    const length = req.headers['content-length']
    if (
      typeof length !== 'string' ||
      !/^\d{1,12}$/.test(length) ||
      req.headers['transfer-encoding']
    ) {
      throw new Refusal(411, 'bad_request', 'The size of the file must be sent.')
    }
    const size = Number(length)
    if (size > MAX_SAVE_BYTES) {
      throw new Refusal(413, 'too_large', 'This file is too large to save here.')
    }
    if (size === 0) {
      throw new Refusal(422, 'empty', 'An empty file cannot be saved.')
    }
    // The right is asked of the CRM now, before a byte is read.
    const first = await projectFile(crm, session, url, { edit: true })
    await serially(first.file.id, async () => {
      // Again, inside the queue: another save may have finished, and the right may have ended meanwhile.
      const { file, projectId } = await projectFile(crm, session, url, { edit: true })
      if (etagOf(file) !== match) {
        const versions = await crm.versions(file.id).catch(() => null)
        const latest = (Array.isArray(versions) ? versions : (versions?.versions ?? []))
          .filter((v) => Number.isInteger(v?.versionNumber))
          .sort((a, b) => b.versionNumber - a.versionNumber)[0]
        const by = typeof latest?.creatorName === 'string' ? latest.creatorName.slice(0, 120) : null
        throw Object.assign(
          new Refusal(
            409,
            'changed',
            by
              ? `${by} saved this file while you were editing it. Nothing was overwritten.`
              : 'Someone saved this file while you were editing it. Nothing was overwritten.'
          ),
          { by }
        )
      }
      const mime =
        typeof file.fileType === 'string' && MIME.test(file.fileType)
          ? file.fileType
          : 'application/octet-stream'
      const stored = await store.put({
        crm,
        organizationId: session.organizationId,
        name: fileLabel(file),
        mime,
        size,
        body: req,
        signal
      })
      if (!(await gate.current(session))) {
        throw new Refusal(401, 'signed_out', 'The CRM sign-in has ended. Sign in again.')
      }
      // The same name and type: saving never renames. The CRM keeps the replaced copy as a numbered version.
      await crm.addVersion(file.id, {
        file_key: stored.key,
        file_url: stored.url,
        file_name: fileLabel(file),
        file_size: size,
        file_type: file.fileType || mime
      })
      const after = (await loadTree(crm, projectId)).files.get(file.id)
      const versions = await crm.versions(file.id).catch(() => null)
      const list = Array.isArray(versions) ? versions : (versions?.versions ?? [])
      send(res, 200, {
        ok: true,
        etag: after ? etagOf(after) : null,
        version:
          list.reduce(
            (m, v) => Math.max(m, Number.isInteger(v?.versionNumber) ? v.versionNumber : 0),
            0
          ) + 1
      })
    })
  }

  return async function handle(req, res, session) {
    const url = new URL(req.url, publicOrigin)
    if (url.pathname !== BASE && !url.pathname.startsWith(`${BASE}/`)) {
      return false
    }
    const action = url.pathname.slice(BASE.length)
    const writing = req.method === 'PUT'
    const switches = settings()
    if (!switches.show) {
      // Switched off: the page does not exist on this computer.
      send(res, 404, {
        code: 'page_off',
        message: 'The Files page is turned off on this computer.'
      })
      return true
    }
    if (req.method !== 'GET' && !writing) {
      // Folders and files cannot be deleted, renamed or moved from here: there is no such route, and no such method.
      send(
        res,
        405,
        {
          code: 'method_not_allowed',
          message: 'This page can read files and save a new version. Nothing else.'
        },
        { Allow: 'GET, PUT' }
      )
      return true
    }
    if (writing) {
      closeAfterAnswer(req, res)
    }
    const origin = req.headers.origin
    if (
      req.headers['sec-fetch-site'] === 'cross-site' ||
      (origin !== undefined && origin !== originOf(req)) ||
      (writing && origin !== originOf(req))
    ) {
      send(res, 403, {
        code: 'foreign_origin',
        message: 'This request does not come from this page.'
      })
      return true
    }
    if ((writing || action === '/ticket') && !bindOk(req, session)) {
      send(res, 401, { code: 'signed_out', message: 'Sign in again to save.' })
      return true
    }
    if (writing && action !== '/file') {
      send(
        res,
        405,
        { code: 'method_not_allowed', message: 'Only a file can be saved.' },
        { Allow: 'GET' }
      )
      return true
    }
    const controller = new AbortController()
    const close = () => controller.abort()
    const untrack = gate.track(session, close)
    res.once('close', close)
    const timeout = AbortSignal.timeout(
      writing || action === '/download' ? BYTES_TIMEOUT_MS : READ_TIMEOUT_MS
    )
    const signal = AbortSignal.any([controller.signal, timeout])
    const crm = createCrm({ gate, session, signal })
    try {
      if (action === '/status') {
        send(res, 200, { show: true, saving: switches.saving })
        return true
      }
      if (action === '/mounts') {
        const state = mapping()
        send(res, 200, {
          saving: switches.saving,
          state: state.state,
          mounts: state.mounts.map((m) => ({ name: m.name })),
          problems: state.problems
        })
        return true
      }
      mountOf(url)
      if (action === '/list') {
        const projectId = url.searchParams.get('project')
        if (!projectId) {
          send(res, 200, { level: 'projects', projects: await listProjects(crm) })
          return true
        }
        const folderId = url.searchParams.get('folder') || null
        if (!validId(projectId) || (folderId && !validId(folderId))) {
          throw new Refusal(400, 'bad_request', 'That address is not valid.')
        }
        const { project, canEdit } = await openProject(crm, session, projectId, { withEdit: true })
        const tree = await loadTree(crm, projectId)
        const path = folderId ? chain(tree, folderId) : []
        if (!path) {
          throw new Refusal(404, 'not_found', 'The CRM has no such folder in this project.')
        }
        send(res, 200, {
          level: 'folder',
          project: {
            id: project.id,
            name:
              String(project.name ?? '')
                .trim()
                .slice(0, 512) || 'Project'
          },
          canEdit: canEdit && switches.saving,
          saving: switches.saving,
          path: path.map((g) => ({ id: g.id, name: g.name })),
          ...listFolder(tree, folderId, canEdit && switches.saving)
        })
      } else if (action === '/file') {
        if (writing) {
          await save(req, res, session, crm, url, signal)
        } else {
          const { file, canEdit } = await projectFile(crm, session, url, { edit: 'flag' })
          send(res, 200, {
            ...publicFile(file, canEdit && switches.saving),
            saving: switches.saving
          })
        }
      } else if (action === '/text') {
        const { file, canEdit } = await projectFile(crm, session, url, { edit: 'flag' })
        const text = await readText(crm, file, signal)
        send(res, 200, {
          ...publicFile(file, canEdit && switches.saving),
          saving: switches.saving,
          text
        })
      } else if (action === '/versions') {
        const { file } = await projectFile(crm, session, url, { edit: false })
        const data = await crm.versions(file.id)
        const rows = Array.isArray(data) ? data : data?.versions
        if (!Array.isArray(rows)) {
          throw new Refusal(503, 'crm_unavailable', 'The CRM sent an answer that cannot be read.')
        }
        const old = rows
          .filter((v) => Number.isInteger(v?.versionNumber) && v.versionNumber > 0)
          .map((v) => ({
            number: v.versionNumber,
            name:
              String(v.fileName ?? '')
                .trim()
                .slice(0, 512) || fileLabel(file),
            size: Number.isFinite(v.fileSize) && v.fileSize >= 0 ? v.fileSize : null,
            savedBy: typeof v.creatorName === 'string' ? v.creatorName.slice(0, 120) : null,
            replacedAt: typeof v.createdAt === 'string' ? v.createdAt.slice(0, 40) : null
          }))
          .sort((a, b) => b.number - a.number)
        send(res, 200, {
          current: {
            number: (old[0]?.number ?? 0) + 1,
            name: fileLabel(file),
            size: publicFile(file, false).size
          },
          older: old
        })
      } else if (action === '/ticket') {
        // Asked with the second value; answers only for a file this person may open and whose bytes can be reached right now
        // (so a missing copy is said on the page, not saved as an error file), then the navigation presents the ticket.
        const { file } = await projectFile(crm, session, url, { edit: false })
        const probe = await openCopy(crm, file, url.searchParams.get('version'), signal)
        await probe.upstream.body?.cancel().catch(() => {})
        const ticket = issueTicket(session, url)
        send(res, 200, { ticket, name: probe.name })
      } else if (action === '/download') {
        if (!acceptTicket(session, url)) {
          throw new Refusal(
            401,
            'signed_out',
            'This download link has run out. Go back to the page and press Download again.'
          )
        }
        const { file } = await projectFile(crm, session, url, { edit: false })
        const range = parseRange(req.headers.range)
        const { upstream, name, type } = await openCopy(
          crm,
          file,
          url.searchParams.get('version'),
          signal,
          range?.header
        )
        if (!(await gate.current(session)) || !upstream.body || signal.aborted) {
          await upstream.body?.cancel().catch(() => {})
          throw new Refusal(401, 'signed_out', 'The CRM sign-in has ended. Sign in again.')
        }
        await sendCopy(
          res,
          upstream,
          { ...HEADERS, 'Content-Disposition': attachment(name), 'Content-Type': type },
          range,
          signal
        )
      } else {
        send(res, 404, { code: 'not_found', message: 'There is nothing at this address.' })
      }
    } catch (error) {
      if (res.headersSent) {
        res.destroy()
      } else if (!(await gate.current(session))) {
        send(res, 401, { code: 'signed_out', message: 'The CRM sign-in has ended. Sign in again.' })
      } else {
        refuse(res, error)
      }
    } finally {
      res.off('close', close)
      untrack()
    }
    return true
  }
}
