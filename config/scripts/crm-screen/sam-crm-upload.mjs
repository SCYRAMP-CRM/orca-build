const DRIVE_ORIGIN = 'https://www.googleapis.com'
const DRIVE_FILES = `${DRIVE_ORIGIN}/drive/v3/files`
const DRIVE_UPLOAD = `${DRIVE_ORIGIN}/upload/drive/v3/files`
const DRIVE_ID = /^[\w-]{1,160}$/
const MAX_UPLOAD_BYTES = 256 * 1024 * 1024

function decodeHeader(header) {
  try {
    return typeof header === 'string' && header.length <= 4096 ? decodeURIComponent(header) : ''
  } catch {
    return ''
  }
}

async function driveFolder(parent, name, headers, signal) {
  const escaped = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
  const query = `trashed=false and mimeType='application/vnd.google-apps.folder' and name='${
    escaped
  }' and '${parent}' in parents`
  const params = new URLSearchParams({ q: query, fields: 'files(id)', pageSize: '1' })
  const existing = await fetch(`${DRIVE_FILES}?${params}`, { headers, signal, redirect: 'error' })
  if (!existing.ok) {
    throw new Error('Cannot list CRM upload folders')
  }
  const found = (await existing.json()).files?.[0]?.id
  if (DRIVE_ID.test(found ?? '')) {
    return found
  }
  const folder = await fetch(`${DRIVE_FILES}?fields=id`, {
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
  if (!folder.ok) {
    throw new Error('Cannot create CRM upload folder')
  }
  const id = (await folder.json()).id
  if (!DRIVE_ID.test(id ?? '')) {
    throw new Error('Invalid CRM upload folder')
  }
  return id
}

export async function uploadSamCrmFile(req, gate, session, requestSignal) {
  const key = decodeHeader(req.headers['x-samcrm-file-key'])
  const name = decodeHeader(req.headers['x-samcrm-file-name'])
  const [bucket, org, year, month, day, leaf, extra] = key.split('/')
  const mime = req.headers['content-type'] ?? 'application/octet-stream'
  const size = Number(req.headers['content-length'])
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
    return { status: 413, body: { error: 'Invalid CRM upload size' } }
  }
  if (
    bucket !== 'server-sided-s3' ||
    org !== session.organizationId ||
    !/^[\w-]{1,128}$/.test(org) ||
    !/^\d{4}$/.test(year ?? '') ||
    !/^\d{2}$/.test(month ?? '') ||
    !/^\d{2}$/.test(day ?? '') ||
    extra !== undefined ||
    !leaf ||
    !name ||
    leaf === '.' ||
    leaf === '..' ||
    /[/\\]/.test(name + leaf) ||
    Array.from(name + leaf).some((character) => character.charCodeAt(0) < 32) ||
    !/^[\w.+-]+\/[\w.+-]+$/.test(mime)
  ) {
    return { status: 400, body: { error: 'Invalid CRM upload destination' } }
  }

  const signal = AbortSignal.any([requestSignal, AbortSignal.timeout(5 * 60_000)])
  const grant = await gate.requestOrg(session, 'upload/gdrive-token', signal)
  if (!grant.ok) {
    return { status: grant.status, body: { error: 'CRM did not authorize this file upload' } }
  }
  const { accessToken, folderId, makePublic } = await grant.json()
  if (typeof accessToken !== 'string' || (folderId && !DRIVE_ID.test(folderId))) {
    throw new Error('Invalid CRM Drive upload grant')
  }
  const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
  let parent = folderId || 'root'
  for (const part of [bucket, org, year, month, day]) {
    parent = await driveFolder(parent, part, headers, signal)
  }
  const init = await fetch(`${DRIVE_UPLOAD}?uploadType=resumable&fields=id`, {
    method: 'POST',
    headers: { ...headers, 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) },
    body: JSON.stringify({ name, mimeType: mime, parents: [parent], appProperties: { path: key } }),
    signal,
    redirect: 'error'
  })
  if (!init.ok) {
    throw new Error('Cannot start CRM Drive upload')
  }
  const target = new URL(init.headers.get('location') ?? '')
  if (
    target.origin !== DRIVE_ORIGIN ||
    target.pathname !== '/upload/drive/v3/files' ||
    target.username ||
    target.password ||
    !target.searchParams.has('upload_id')
  ) {
    throw new Error('Invalid CRM Drive upload URL')
  }
  const upload = await fetch(target, {
    method: 'PUT',
    headers: { 'Content-Type': mime, 'Content-Length': String(size) },
    body: req,
    duplex: 'half',
    signal,
    redirect: 'error'
  })
  if (!upload.ok) {
    throw new Error('CRM Drive rejected file bytes')
  }
  const { id } = await upload.json()
  if (!DRIVE_ID.test(id ?? '')) {
    throw new Error('Invalid CRM Drive file id')
  }
  if (makePublic === true) {
    await fetch(`${DRIVE_FILES}/${id}/permissions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      signal,
      redirect: 'error'
    })
      .then((response) => response.body?.cancel())
      .catch(() => {})
  }
  return { status: 201, body: { key, url: `https://drive.google.com/file/d/${id}/view` } }
}
