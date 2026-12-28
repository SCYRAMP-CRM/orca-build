import { entryBindHeader, newEntryBind, saveEntryBind } from '../direct-entry/local-entry-bind'

const BASE = '/orca-files'

export type MappingProblem = { entry: number; name?: string; message: string }
export type MountsAnswer = {
  /** Whether the owner allows saving on this computer (the server refuses every save when it does not). */
  saving: boolean
  state: 'ok' | 'default' | 'invalid' | 'unreadable'
  mounts: { name: string }[]
  problems: MappingProblem[]
}
export type ProjectRow = { id: string; name: string; locked: boolean }
export type FolderRow = { id: string; name: string }
export type FileRow = {
  id: string
  name: string
  size: number | null
  type: string | null
  text: boolean
  canEdit: boolean
  etag: string
}
/** Saving is the owner's switch; `canEdit` already counts it. */
export type SavingFlag = { saving?: boolean }
export type ProjectsAnswer = { level: 'projects'; projects: ProjectRow[] }
export type FolderAnswer = SavingFlag & {
  level: 'folder'
  project: { id: string; name: string }
  canEdit: boolean
  path: FolderRow[]
  folders: FolderRow[]
  files: FileRow[]
}
export type VersionRow = {
  number: number
  name: string
  size: number | null
  savedBy: string | null
  replacedAt: string | null
}
export type VersionsAnswer = {
  current: { number: number; name: string; size: number | null }
  older: VersionRow[]
}
export type SaveAnswer = { ok: true; etag: string | null; version: number }

export type FilesFailure =
  | 'off'
  | 'signed_out'
  | 'forbidden'
  | 'not_found'
  | 'changed'
  | 'unavailable'
  | 'other'

export class FilesError extends Error {
  readonly kind: FilesFailure
  readonly code: string
  readonly status: number
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
    this.kind =
      code === 'changed'
        ? 'changed'
        : code === 'page_off'
          ? 'off'
          : status === 401
            ? 'signed_out'
            : status === 403 || code === 'read_only'
              ? 'forbidden'
              : status === 404
                ? 'not_found'
                : status >= 500 || status === 0
                  ? 'unavailable'
                  : 'other'
  }
}

async function failure(response: Response): Promise<FilesError> {
  if (response.status === 401 && response.headers.get('x-orca-bind') === 'required') {
    return new FilesError(401, 'bind_required', '')
  }
  const body = (await response.json().catch(() => null)) as {
    code?: unknown
    message?: unknown
  } | null
  return new FilesError(
    response.status,
    typeof body?.code === 'string' ? body.code : '',
    typeof body?.message === 'string' ? body.message : ''
  )
}

export function filesUrl(
  action: string,
  params: Record<string, string | null | undefined>
): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      query.set(key, value)
    }
  }
  return `${BASE}/${action}?${query}`
}

export async function filesGet<T>(
  action: string,
  params: Record<string, string | null | undefined>,
  signal: AbortSignal
): Promise<T> {
  let response: Response
  try {
    response = await fetch(filesUrl(action, params), {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', ...entryBindHeader() },
      signal
    })
  } catch (error) {
    if (signal.aborted) {
      throw error
    }
    throw new FilesError(0, 'network', '')
  }
  if (!response.ok) {
    throw await failure(response)
  }
  try {
    return (await response.json()) as T
  } catch {
    throw new FilesError(response.status === 200 ? 0 : response.status, 'unreadable', '')
  }
}

/** The second value a change needs. A host that records its hash at sign-in gave the page one; where none was given the page makes its own. */
async function bindHeaders(): Promise<Record<string, string>> {
  const given = entryBindHeader()
  if (Object.keys(given).length) {
    return given
  }
  saveEntryBind((await newEntryBind()).bind)
  return entryBindHeader()
}

/**
 * Downloads a file or an earlier version. A download is a plain browser navigation that cannot carry the second value, so the
 * page first asks for a one-use ticket (with the value) and then follows the link that holds it.
 */
export async function filesDownload(
  params: Record<string, string>,
  version: string
): Promise<void> {
  let response: Response
  try {
    response = await fetch(filesUrl('ticket', { ...params, version }), {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Accept: 'application/json', ...(await bindHeaders()) }
    })
  } catch {
    throw new FilesError(0, 'network', '')
  }
  if (!response.ok) {
    throw await failure(response)
  }
  const body = (await response.json().catch(() => null)) as { ticket?: unknown } | null
  if (typeof body?.ticket !== 'string') {
    throw new FilesError(0, 'unreadable', '')
  }
  const href = filesUrl('download', { ...params, version, ticket: body.ticket })
  // Ask for the first byte of the very link the browser (or a phone's system downloader) is about to open, so a refusal is
  // said here in words instead of ending as "Download unsuccessful" somewhere else.
  let check: Response
  try {
    check = await fetch(href, {
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { Range: 'bytes=0-0' }
    })
  } catch {
    throw new FilesError(0, 'network', '')
  }
  void check.body?.cancel().catch(() => {})
  if (check.status !== 200 && check.status !== 206) {
    throw await failure(check)
  }
  const link = document.createElement('a')
  link.href = href
  link.download = ''
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
}

/** Sends the new content as the next version of the file. Progress is reported while the bytes go. */
export function filesSave(
  params: Record<string, string>,
  body: Blob,
  etag: string,
  onProgress: (sent: number, total: number) => void
): { done: Promise<SaveAnswer>; cancel: () => void } {
  const request = new XMLHttpRequest()
  const done = bindHeaders().then(
    (bind) =>
      new Promise<SaveAnswer>((resolve, reject) => {
        request.open('PUT', filesUrl('file', params))
        request.setRequestHeader('If-Match', etag)
        for (const [name, value] of Object.entries(bind)) {
          request.setRequestHeader(name, value)
        }
        request.upload.onprogress = (event) =>
          event.lengthComputable && onProgress(event.loaded, event.total)
        request.onerror = () => reject(new FilesError(0, 'network', ''))
        request.onabort = () => reject(new FilesError(0, 'aborted', ''))
        request.onload = () => {
          let data: { ok?: boolean; code?: string; message?: string } & Partial<SaveAnswer> = {}
          try {
            data = JSON.parse(request.responseText) as typeof data
          } catch {
            data = {}
          }
          if (request.status === 200 && data.ok === true) {
            resolve({ ok: true, etag: data.etag ?? null, version: data.version ?? 0 })
          } else {
            reject(new FilesError(request.status, data.code ?? '', data.message ?? ''))
          }
        }
        request.send(body)
      })
  )
  return { done, cancel: () => request.abort() }
}

export function formatSize(bytes: number | null): string {
  if (bytes === null) {
    return ''
  }
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** Where the page is, kept in the address so refresh and Back return to it. */
export type Place = { mount: string; project: string; folder: string; file: string }
export const NOWHERE: Place = { mount: '', project: '', folder: '', file: '' }

export function placeFromLocation(search: string): Place {
  const q = new URLSearchParams(search)
  return {
    mount: q.get('m') ?? '',
    project: q.get('p') ?? '',
    folder: q.get('f') ?? '',
    file: q.get('i') ?? ''
  }
}

export function placeQuery(place: Place): string {
  const q = new URLSearchParams()
  for (const [key, value] of [
    ['m', place.mount],
    ['p', place.project],
    ['f', place.folder],
    ['i', place.file]
  ] as const) {
    if (value) {
      q.set(key, value)
    }
  }
  const text = q.toString()
  return text ? `?${text}` : ''
}
