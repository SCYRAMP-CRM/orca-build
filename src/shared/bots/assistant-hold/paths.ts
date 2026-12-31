// Path rules for the hold: where a path lands after `..` is resolved, and whether it lies in a
// folder that is live (never ordinary work) or one Orca made for this very worker. Pure and lexical:
// a link that points elsewhere is the caller's to resolve first (`realPath` in the input).

export type PathFacts = {
  cwd: string
  ownFolders: readonly string[]
  livePlaces: readonly string[]
  /** Resolves links on the real disk; absent in tests. Never throws, returns the path if unsure. */
  realPath?: ((path: string) => string) | undefined
  /** Where Git Bash's `/tmp` really is, when the line being read is a Bash line. */
  shTemp?: string | undefined
}

/** One spelling for comparison: forward slashes, no trailing slash, `..` and `.` resolved,
 *  lower case, `/c/...` and `C:` alike. Relative paths are taken from `base`. */
export function normalizePath(path: string, base: string): string {
  let text = path
    .trim()
    .replace(/^["']|["']$/g, '')
    .replaceAll('\\', '/')
  if (text.startsWith('~')) {
    text = `/~home${text.slice(1)}`
  }
  const drive = /^\/([a-zA-Z])\/(.*)$/.exec(text)
  if (drive) {
    text = `${drive[1]}:/${drive[2]}`
  }
  const isAbsolute = /^[a-zA-Z]:\//.test(text) || text.startsWith('/') || /^[a-zA-Z]:$/.test(text)
  if (!isAbsolute) {
    text = `${normalizeBase(base)}/${text}`
  }
  const prefix = /^[a-zA-Z]:/.test(text) ? text.slice(0, 2) : ''
  const rest = prefix ? text.slice(2) : text
  const parts: string[] = []
  for (const part of rest.split('/')) {
    if (part === '' || part === '.') {
      continue
    }
    if (part === '..') {
      parts.pop()
    } else {
      parts.push(part)
    }
  }
  return `${prefix}/${parts.join('/')}`.toLowerCase().replace(/\/$/, '') || '/'
}

function normalizeBase(base: string): string {
  const text = base.replaceAll('\\', '/')
  const drive = /^\/([a-zA-Z])\/(.*)$/.exec(text)
  return drive ? `${drive[1]}:/${drive[2]}` : text
}

export function isInside(path: string, folder: string): boolean {
  const p = path.toLowerCase()
  const f = folder.toLowerCase()
  return p === f || p.startsWith(f.endsWith('/') ? f : `${f}/`)
}

/** `normalizePath`, with Git Bash's `/tmp` read as the folder it is. */
export function placeOf(path: string, base: string, shTemp: string | undefined): string {
  const lexical = normalizePath(path, base)
  const inTmp = shTemp ? /^\/tmp(\/.*)?$/.exec(lexical) : null
  return inTmp ? normalizePath(`${shTemp}${inTmp[1] ?? ''}`, base) : lexical
}

export function resolveForHold(path: string, facts: PathFacts): string {
  const lexical = placeOf(path, facts.cwd, facts.shTemp)
  if (!facts.realPath) {
    return lexical
  }
  try {
    return normalizePath(facts.realPath(lexical), facts.cwd)
  } catch {
    return lexical
  }
}

const liveCache = new WeakMap<readonly string[], string[]>()
function normalizedList(list: readonly string[], base: string, realPath: PathFacts['realPath']) {
  const key = list
  const cached = realPath ? undefined : liveCache.get(key)
  if (cached) {
    return cached
  }
  const out = list.map((entry) => normalizePath(entry, base))
  if (realPath) {
    for (const entry of list) {
      try {
        out.push(normalizePath(realPath(entry), base))
      } catch {
        // The place may not exist here; its plain spelling stays.
      }
    }
  } else {
    liveCache.set(key, out)
  }
  return out
}

/** The live place this path lies in, as the owner wrote it, or null. */
export function livePlaceOf(path: string, facts: PathFacts): string | null {
  const resolved = resolveForHold(path, facts)
  const normalized = normalizedList(facts.livePlaces, facts.cwd, facts.realPath)
  const index = normalized.findIndex((place) => isInside(resolved, place))
  return index === -1 ? null : (facts.livePlaces[index % facts.livePlaces.length] ?? null)
}

export function insideOwnFolder(path: string, facts: PathFacts): boolean {
  const resolved = resolveForHold(path, facts)
  return normalizedList(facts.ownFolders, facts.cwd, facts.realPath).some((folder) =>
    isInside(resolved, folder)
  )
}

/** A word that stands for a place not yet known: a variable, a glob, a command in backticks. */
export function isUnresolved(word: string): boolean {
  return /[$`*?[]|%[A-Za-z_]+%|^~[^/\\]/.test(word)
}
