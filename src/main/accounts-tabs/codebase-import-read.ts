// What is read from the CRM for the codebases copy, turned into rows to copy: the codebases with their detail rows and the platform
// accounts with the codebases they are connected to. NO SECRET IS EVER COPIED: a .env is reduced to "there is one" and a count of its
// NAME=value lines, a password to "there is one", and an address or note that looks like it holds a secret is flagged hidden.
import { createHash } from 'node:crypto'
import {
  DETAIL_KINDS,
  countEnvVars,
  safeText,
  safeUrl,
  type DetailKind
} from '../../shared/accounts-tabs/codebase-accounts'

export type CopyCodebase = {
  sourceId: string
  name: string
  repoUrl: string | null
  repoUrlHidden: boolean
  localPath: string | null
  description: string | null
  descriptionHidden: boolean
  stack: string | null
  ownerName: string | null
  serviceNames: string[]
  hasEnv: boolean
  envVarCount: number
  isDisabled: boolean
  sourceCreatedAt: string | null
  sourceUpdatedAt: string | null
  details: CopyDetail[]
}
type CopyDetail = {
  sourceId: string
  name: string
  kind: DetailKind | null
  url: string | null
  urlHidden: boolean
  description: string | null
  descriptionHidden: boolean
  emailSourceId: string | null
  sortOrder: number
  isDisabled: boolean
}
type CopyLink = {
  codebaseSourceId: string
  parts: ('be' | 'fe')[]
}
export type CopyPlatform = {
  sourceId: string
  platform: string
  accountType: string | null
  name: string | null
  signInEmail: string | null
  emailSourceId: string | null
  phone: string | null
  contactName: string | null
  /** (0005): the type is switched off on the CRM; the phone is linked to a contact; that contact is switched off. */
  accountTypeDisabled: boolean
  contactLinked: boolean
  contactDisabled: boolean
  hasPassword: boolean
  isDisabled: boolean
  sourceCreatedAt: string | null
  sourceUpdatedAt: string | null
  links: CopyLink[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
/** A list of words goes to the database as one text joined by this character (chr(31), which no name contains) and is split there by string_to_array: no array or JSON typing is left to the driver. An empty list is an empty text, which splits to an empty array. */
export const SEP = String.fromCharCode(31)

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
const stamp = (v: unknown): string | null =>
  typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null
const uuidOr = (v: unknown): string | null => (typeof v === 'string' && UUID.test(v) ? v : null)

/** The CRM's codebase list as copy rows. A row without a CRM id or a name is left out (counted in `skipped`). The .env text goes in and only its count comes out. */
export function readCrmCodebases(
  raw: unknown
): { rows: CopyCodebase[]; skipped: number; hidden: number } | null {
  const list = Array.isArray(raw)
    ? raw
    : isObject(raw) && Array.isArray(raw.codebases)
      ? raw.codebases
      : null
  if (!list) {
    return null
  }
  const rows: CopyCodebase[] = []
  let skipped = 0
  let hidden = 0
  for (const r of list) {
    const id = isObject(r) ? uuidOr(r.id) : null
    const name = isObject(r) ? text(r.name, 200) : null
    if (!isObject(r) || !id || !name) {
      skipped++
      continue
    }
    const repo = safeUrl(r.repoUrl)
    const desc = safeText(r.description)
    const details: CopyDetail[] = []
    for (const [i, d] of (Array.isArray(r.details) ? r.details : []).entries()) {
      const did = isObject(d) ? uuidOr(d.id) : null
      const dname = isObject(d) ? text(d.name, 200) : null
      if (!isObject(d) || !did || !dname) {
        continue
      }
      const url = safeUrl(d.url)
      const ddesc = safeText(d.description)
      if (url.hidden) {
        hidden++
      }
      if (ddesc.hidden) {
        hidden++
      }
      details.push({
        sourceId: did,
        name: dname,
        kind: DETAIL_KINDS.includes(d.kind as DetailKind) ? (d.kind as DetailKind) : null,
        url: url.url,
        urlHidden: url.hidden,
        description: ddesc.text,
        descriptionHidden: ddesc.hidden,
        emailSourceId: uuidOr(d.emailAccountId),
        sortOrder:
          typeof d.sortOrder === 'number' && Number.isFinite(d.sortOrder)
            ? Math.trunc(d.sortOrder)
            : i,
        isDisabled: d.isDisabled === true
      })
    }
    if (repo.hidden) {
      hidden++
    }
    if (desc.hidden) {
      hidden++
    }
    const env = typeof r.envContent === 'string' ? r.envContent : ''
    const envVarCount = countEnvVars(env)
    rows.push({
      sourceId: id,
      name,
      repoUrl: repo.url,
      repoUrlHidden: repo.hidden,
      localPath: text(r.localPath, 500),
      description: desc.text,
      descriptionHidden: desc.hidden,
      stack: text(r.stack, 500),
      ownerName: text(r.ownerName, 200) ?? text(r.ownerUsername, 200),
      serviceNames: (Array.isArray(r.services) ? r.services : [])
        .map((s) => (isObject(s) ? text(s.name, 200) : null))
        .filter((s): s is string => s !== null)
        .slice(0, 20),
      // "there is one" = any text at all (even with no NAME=value lines, it may hold something): only the flag and the count are kept.
      hasEnv: env.trim() !== '',
      envVarCount,
      isDisabled: r.isDisabled === true,
      sourceCreatedAt: stamp(r.createdAt),
      sourceUpdatedAt: stamp(r.updatedAt),
      details
    })
  }
  return { rows, skipped, hidden }
}

/** The CRM's platform accounts as copy rows. The password goes in as "is there one" and is dropped on the spot. */
export function readCrmPlatforms(raw: unknown): { rows: CopyPlatform[]; skipped: number } | null {
  const list = Array.isArray(raw)
    ? raw
    : isObject(raw) && Array.isArray(raw.vercelAccounts)
      ? raw.vercelAccounts
      : null
  if (!list) {
    return null
  }
  const rows: CopyPlatform[] = []
  let skipped = 0
  for (const r of list) {
    const id = isObject(r) ? uuidOr(r.id) : null
    const platform = isObject(r) ? text(r.platform, 80) : null
    if (!isObject(r) || !id || !platform) {
      skipped++
      continue
    }
    const links: CopyLink[] = []
    for (const c of Array.isArray(r.codebases) ? r.codebases : []) {
      const cid = isObject(c) ? uuidOr(c.id) : null
      if (!isObject(c) || !cid) {
        continue
      }
      links.push({
        codebaseSourceId: cid,
        parts: (Array.isArray(c.parts) ? c.parts : []).filter(
          (p): p is 'be' | 'fe' => p === 'be' || p === 'fe'
        )
      })
    }
    rows.push({
      sourceId: id,
      platform,
      accountType: text(r.accountTypeName, 80),
      name: text(r.name, 200),
      signInEmail: text(r.email, 200),
      emailSourceId: uuidOr(r.emailAccountId),
      phone: text(r.phone, 60),
      contactName: text(r.contactName, 200),
      accountTypeDisabled: r.accountTypeDisabled === true,
      contactLinked: typeof r.contactId === 'string' && r.contactId !== '',
      contactDisabled: r.contactDisabled === true,
      hasPassword: typeof r.password === 'string' && r.password !== '',
      isDisabled: r.isDisabled === true,
      sourceCreatedAt: stamp(r.createdAt),
      sourceUpdatedAt: stamp(r.updatedAt),
      links
    })
  }
  return { rows, skipped }
}

const sha = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')

/** The fingerprint of a copy row (everything that is copied): equal means nothing needs writing. */
export function codebaseFingerprint(c: CopyCodebase): string {
  const details = [...c.details].sort((a, b) => a.sourceId.localeCompare(b.sourceId))
  return sha([
    c.name,
    c.repoUrl,
    c.repoUrlHidden,
    c.localPath,
    c.description,
    c.descriptionHidden,
    c.stack,
    c.ownerName,
    c.serviceNames,
    c.hasEnv,
    c.envVarCount,
    c.isDisabled,
    c.sourceCreatedAt,
    c.sourceUpdatedAt,
    details
  ])
}
export function platformFingerprint(p: CopyPlatform): string {
  const links = [...p.links].sort((a, b) => a.codebaseSourceId.localeCompare(b.codebaseSourceId))
  return sha([
    p.platform,
    p.accountType,
    p.name,
    p.signInEmail,
    p.emailSourceId,
    p.phone,
    p.contactName,
    p.accountTypeDisabled,
    p.contactLinked,
    p.contactDisabled,
    p.hasPassword,
    p.isDisabled,
    p.sourceCreatedAt,
    p.sourceUpdatedAt,
    links
  ])
}
