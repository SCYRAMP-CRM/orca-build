// What the Files page may ask the CRM. This is the whole list: nothing here can delete, rename, move, disable or
// regroup a folder or a file. The one thing it can write is a new version of a file (addVersion).
// Every call is made with the signed-in person's own CRM session, so the CRM answers for that person.

const ID = /^[\w-]{1,128}$/
const MAX_JSON_BYTES = 8 * 1024 * 1024

/** An answer the page can show. `status` is the HTTP status, `code` a stable word, `message` plain English. */
export class Refusal extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const validId = (value) => typeof value === 'string' && ID.test(value)

const UNAVAILABLE = ['crm_unavailable', 'The CRM cannot be reached right now.']

function refusalFor(status) {
  switch (status) {
    case 401:
      return new Refusal(401, 'signed_out', 'The CRM sign-in has ended. Sign in again.')
    case 403:
      return new Refusal(403, 'forbidden', 'The CRM does not let this account do that.')
    case 404:
      return new Refusal(
        404,
        'not_found',
        'The CRM has no such item, or it is not visible to this account.'
      )
    case 429:
      return new Refusal(429, 'busy', 'The CRM is busy. Try again in a moment.')
    case 400:
    case 413:
    case 422:
      return new Refusal(422, 'crm_refused', 'The CRM did not accept this change.')
    default:
      return new Refusal(503, ...UNAVAILABLE)
  }
}

// The CRM's own file route (`files/:id/raw`) loads the whole file into the CRM server's memory and answers it in one piece:
// that fails for files over about 4 MB (the CRM host's 6 MB reply limit) and for file names with letters outside Latin-1
// (a header it cannot write). Say so plainly instead of "cannot be reached".
const RAW_FAILED = new Refusal(
  502,
  'crm_file_failed',
  'The CRM could not send this file. Very large files and some file names (letters outside Western European ones) fail in the CRM itself; the file is not lost. Open it in the CRM.'
)

export function createCrm({ gate, session, signal }) {
  async function ask(call, onStatus = refusalFor) {
    let response
    try {
      response = await call()
    } catch {
      throw new Refusal(503, ...UNAVAILABLE)
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw onStatus(response.status)
    }
    return response
  }
  async function json(path) {
    const response = await ask(() => gate.requestOrg(session, path, signal))
    try {
      const text = await response.text()
      if (text.length > MAX_JSON_BYTES) {
        throw new Error('too large')
      }
      return JSON.parse(text)
    } catch {
      throw new Refusal(503, 'crm_unavailable', 'The CRM sent an answer that cannot be read.')
    }
  }
  const need = (id) => {
    if (!validId(id)) {
      throw new Refusal(400, 'bad_request', 'That address is not valid.')
    }
    return id
  }
  return {
    me: () => json('me'),
    hierarchy: () => json('hierarchy-access/me'),
    projects: (offset) =>
      json(`projects?${new URLSearchParams({ limit: '1000', offset: String(offset) })}`),
    project: (id) => json(`projects/${need(id)}`),
    groups: (projectId) =>
      json(`file-groups?${new URLSearchParams({ projectId: need(projectId) })}`),
    files: (projectId) =>
      json(`files?${new URLSearchParams({ source: `project:${need(projectId)}`, all: 'true' })}`),
    versions: (fileId) => json(`files/${need(fileId)}/versions`),
    /** The file's current bytes, streamed by the CRM from its storage. Returns the Response. */
    raw: (fileId, rawSignal) =>
      ask(
        () => gate.requestOrg(session, `files/${need(fileId)}/raw`, rawSignal ?? signal),
        (status) =>
          status === 401 || status === 404 || status === 429 ? refusalFor(status) : RAW_FAILED
      ),
    /** The CRM's short-lived upload grant. It refuses people who may not upload. */
    driveToken: () => json('upload/gdrive-token'),
    /** The only write: the file's current content becomes a history version and this becomes the current one. */
    async addVersion(fileId, body) {
      const csrf = await gate.frontendCsrf(session)
      if (!csrf) {
        throw new Refusal(503, ...UNAVAILABLE)
      }
      await ask(() =>
        gate.requestFrontend(session, `/v1/org/files/${need(fileId)}/version`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
          body: JSON.stringify(body),
          signal
        })
      )
    }
  }
}
