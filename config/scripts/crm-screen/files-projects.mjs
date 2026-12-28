import { createHash } from 'node:crypto'
import { Refusal, validId } from './files-crm.mjs'

// The source "crm-projects": the CRM's projects, each holding its own CRM folders and files.
// The CRM decides who may open a project. This code asks it again on every request and keeps the answers
// for that one request only. File addresses and storage keys the CRM sends are never passed on.

const MAX_PROJECT_PAGES = 20
export const MAX_TEXT_BYTES = 1024 * 1024
const TEXT_EXTENSIONS = new Set(
  'txt md markdown csv tsv log json jsonl xml yml yaml toml ini cfg conf env html htm css sql rtf tex srt vtt'.split(
    ' '
  )
)
const TEXT_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/x-yaml',
  'application/yaml'
])

const label = (value) => (typeof value === 'string' ? value.trim().slice(0, 512) : '')

function fileName(file) {
  return label(file.fileName) || label(label(file.fileKey).split('/').pop()) || 'File'
}

/** The page may offer its own editor for this file (it still has to be valid text at the time it is opened). */
export function looksLikeText(file) {
  const type = label(file.fileType).toLowerCase().split(';')[0]
  if (type.startsWith('text/') || TEXT_TYPES.has(type)) {
    return true
  }
  const dot = fileName(file).lastIndexOf('.')
  return (
    dot > 0 &&
    TEXT_EXTENSIONS.has(
      fileName(file)
        .slice(dot + 1)
        .toLowerCase()
    )
  )
}

/** Changes whenever the CRM's current copy changes: each save has a new storage key and address. */
export function etagOf(file) {
  const hash = createHash('sha256')
    .update(`${file.fileKey ?? ''}\0${file.fileUrl ?? ''}\0${file.fileSize ?? ''}\0${file.id}`)
    .digest('hex')
    .slice(0, 32)
  return `"${hash}"`
}

async function allProjects(crm) {
  const all = []
  let offset = 0
  for (let page = 0; page < MAX_PROJECT_PAGES; page += 1) {
    const data = await crm.projects(offset)
    const rows = Array.isArray(data) ? data : data?.projects
    if (!Array.isArray(rows)) {
      throw new Refusal(503, 'crm_unavailable', 'The CRM sent an answer that cannot be read.')
    }
    all.push(...rows)
    offset += rows.length
    if (!rows.length || !(Number(data?.total) > offset)) {
      break
    }
  }
  return all
}

/** The projects the CRM lists for this person. One they may not open is kept, locked, only if the CRM names it. */
export async function listProjects(crm) {
  return (await allProjects(crm))
    .filter((p) => validId(p?.id) && p.isDisabled !== true && label(p.name))
    .map((p) => ({ id: p.id, name: label(p.name), locked: p.canOpen !== true }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }))
}

/** Is the project open to every member of the organisation by its own say-so: public, or its scope is the whole organisation. */
export function openToEveryMember(project, organizationId) {
  return (
    project.visibility === 'public' ||
    ((project.scopeLevel || 'organization') === 'organization' &&
      (project.scopeId || organizationId) === organizationId)
  )
}

/**
 * May this person change this project's files? The owner's rule, written from what the CRM itself tells this person
 * (the live CRM does not check it on its own file routes yet, item 304, so this is the check):
 *  - never a client seat or an advertiser: only the organisation's own seats (role admin or staff) may change anything;
 *  - and only in a project they may open;
 *  - then any one of: the organisation's admin or head (full access), the project's manager, a share with the file-edit
 *    right, a hierarchy update right on the project's own node (or on the whole organisation), or a project that is open to
 *    the whole organisation (public, or scoped to the organisation).
 * Rights add up: a view-only share takes nothing away from a project that is open to every member.
 * A hierarchy right on a node ABOVE the project's own is not counted here (the CRM counts it): stricter, never looser.
 */
export function decideEdit({ me, grant, project, listed, organizationId }) {
  const role = me?.role
  if (role !== 'admin' && role !== 'staff') {
    return false
  }
  if (listed?.canOpen !== true) {
    return false
  }
  if (grant?.isFullAccess === true) {
    return true
  }
  if (typeof me?.userId === 'string' && project.managerId === me.userId) {
    return true
  }
  if (listed.canEditFiles === true) {
    return true
  }
  if (
    grant?.canUpdate === true &&
    (grant.scopeLevel === 'organization' ||
      (grant.scopeLevel === (project.scopeLevel || 'organization') &&
        grant.scopeId === (project.scopeId || organizationId)))
  ) {
    return true
  }
  return openToEveryMember(project, organizationId)
}

/**
 * Opens a project for this request. The CRM must open it for this person (the project call answers 403 otherwise); `withEdit`
 * also works out whether files can be changed. Asked again on every request, nothing is kept. Throws Refusal 403 or 404.
 */
export async function openProject(crm, session, projectId, { withEdit }) {
  const project = await crm.project(projectId)
  if (
    project?.id !== projectId ||
    project.organizationId !== session.organizationId ||
    project.isDisabled === true
  ) {
    throw new Refusal(403, 'forbidden', 'This project is not open to this account.')
  }
  if (!withEdit) {
    return { project, canEdit: false }
  }
  // The list carries the CRM's own verdict on opening and on the share's file-edit right.
  const listed = (await allProjects(crm)).find((p) => p?.id === projectId)
  if (!listed || listed.canOpen !== true) {
    throw new Refusal(403, 'forbidden', 'This project is not open to this account.')
  }
  const [me, grant] = await Promise.all([
    crm.me().catch(() => null),
    crm.hierarchy().catch(() => null)
  ])
  return {
    project,
    canEdit: decideEdit({
      me,
      grant,
      project,
      listed,
      organizationId: session.organizationId
    })
  }
}

export async function loadTree(crm, projectId) {
  const source = `project:${projectId}`
  const [groupData, fileData] = await Promise.all([crm.groups(projectId), crm.files(projectId)])
  const groupRows = Array.isArray(groupData) ? groupData : groupData?.groups
  const fileRows = Array.isArray(fileData) ? fileData : fileData?.files
  if (!Array.isArray(groupRows) || !Array.isArray(fileRows)) {
    throw new Refusal(503, 'crm_unavailable', 'The CRM sent an answer that cannot be read.')
  }
  const groups = new Map()
  for (const g of groupRows) {
    if (validId(g?.id) && g.projectId === projectId && g.isDisabled !== true && label(g.name)) {
      groups.set(g.id, {
        id: g.id,
        name: label(g.name),
        parentId: validId(g.parentId) ? g.parentId : null
      })
    }
  }
  const files = new Map()
  for (const f of fileRows) {
    if (validId(f?.id) && f.source === source && f.isDisabled !== true) {
      files.set(f.id, f)
    }
  }
  return { groups, files }
}

/** The folder chain from the top down to `folderId`, or null if it is not a folder of this project. */
export function chain(tree, folderId) {
  const path = []
  let id = folderId
  while (id) {
    const group = tree.groups.get(id)
    if (!group || path.length > 64) {
      return null
    }
    path.unshift(group)
    id = group.parentId
  }
  return path
}

/** What the page may know about a file. Never the CRM's storage address or key. */
export function publicFile(file, canEdit) {
  return {
    id: file.id,
    name: fileName(file),
    size: Number.isFinite(file.fileSize) && file.fileSize >= 0 ? file.fileSize : null,
    type: label(file.fileType) || null,
    text: looksLikeText(file),
    canEdit,
    etag: etagOf(file)
  }
}

export function listFolder(tree, folderId, canEdit) {
  const here = (parent) => (parent ?? null) === (folderId ?? null)
  const sort = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' })
  return {
    folders: [...tree.groups.values()]
      .filter((g) => here(g.parentId))
      .map((g) => ({ id: g.id, name: g.name }))
      .sort(sort),
    files: [...tree.files.values()]
      .filter((f) => here(validId(f.groupId) ? f.groupId : null))
      .map((f) => publicFile(f, canEdit))
      .sort(sort)
  }
}

export const fileLabel = fileName
