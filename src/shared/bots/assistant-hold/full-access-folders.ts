// The files and folders a job makes for itself: what it then changes or deletes there is its own
// business. Something counts only when it was not there before the call that makes it.
import { cmdLine } from './command-args'
import { withoutLongPrefix } from './full-access-targets'
import { NEW_PART, SOME_ITEM, type TempDirs } from './full-access-temp'
import { plainCommand } from './full-access-text'
import { isInside, isUnresolved, placeOf } from './paths'
import { stripPrefixes } from './prefixes'
import { DELETERS, deleteTargets } from './rules-files'
import { commandName, parseShell, type Segment } from './shell-parse'

export type MadeCall = {
  tool: string
  input: unknown
  cwd: string
  livePlaces: readonly string[]
  exists: (path: string) => boolean
  readText: (path: string) => string | null
  tempDirs?: TempDirs | undefined
}

export type Made = {
  /** Made by this call: the job's own from now on. */
  keep: string[]
  /** Named to be deleted and not there before this call: its own for this call only. */
  once: string[]
}

const SHELL = new Set(['Bash', 'PowerShell'])
const MOVES = /^(mv|move|move-item|mi|ren|rename|rename-item|rni)$/
const METHOD_MOVE =
  /::(Move|CreateSymbolicLink|CreateHardLink|CreateAsSymbolicLink)\b|\.MoveTo\s*\(/i
const OUTPUT_FLAG = /^(-o|-O|--output|--out|-OutFile)$/
const WRITERS = /^(set-content|sc|add-content|ac|out-file|tee|tee-object|export-csv|export-clixml)$/

const MAX_SCRIPT = 262_144

/** The shell script a command runs, if it runs one. */
function scriptRun(first: string, name: string, texts: readonly string[]): string | undefined {
  if (/\.(sh|ps1)$/i.test(first)) {
    return first
  }
  if (name === 'powershell' || name === 'pwsh') {
    return after(texts, /^-file$/i)
  }
  if (name === 'bash' || name === 'sh' || name === 'source' || name === '.') {
    const file = texts.find((t) => !t.startsWith('-'))
    return texts.some((t) => /^-l?c$/.test(t)) ? undefined : file
  }
  return undefined
}

type Named = {
  folders: string[]
  files: string[]
  deletes: string[]
  moves: { from: string[]; to: string }[]
  links: string[]
  opaque: boolean
}

const known = (text: string): boolean => text.length > 0 && !isUnresolved(text)

/** The value after `-name`, or undefined. */
const after = (texts: readonly string[], name: RegExp): string | undefined => {
  const at = texts.findIndex((t) => name.test(t))
  return at === -1 ? undefined : texts[at + 1]
}

function readLine(command: string, call: MadeCall, powershell: boolean, depth: number): Named {
  const shTemp = powershell ? undefined : (call.tempDirs?.tmp ?? call.tempDirs?.temp)
  const fresh: string[] = []
  const plain = plainCommand(command, { ...call, fresh }, powershell)
  const named: Named = {
    folders: [],
    files: [],
    deletes: [],
    moves: [],
    links: [],
    opaque: METHOD_MOVE.test(plain)
  }
  let cwd = call.cwd
  const place = (path: string): string => placeOf(path, cwd, shTemp)
  const push = (list: string[], written: string | undefined): void => {
    const path = written && withoutLongPrefix(written)
    if (path && known(path) && !/^(\/dev\/|nul$|\$null$)/i.test(path)) {
      list.push(place(path))
    }
  }
  const nested = (text: string, inner: boolean): void => {
    if (depth < 3) {
      const found = readLine(text, { ...call, cwd }, inner, depth + 1)
      named.folders.push(...found.folders)
      named.files.push(...found.files)
      named.deletes.push(...found.deletes)
      named.moves.push(...found.moves)
      named.links.push(...found.links)
      named.opaque ||= found.opaque
    }
  }
  const one = (segment: Segment): void => {
    for (const redirect of segment.redirects) {
      if (redirect.op.startsWith('>') && !redirect.target.dynamic) {
        push(named.files, redirect.target.text)
      }
    }
    const { words } = stripPrefixes(segment.words)
    const name = commandName(words[0]?.text ?? '')
    const args = words.slice(1).filter((w) => !w.dynamic)
    const texts = args.map((w) => w.text)
    const bare = texts.filter((t) => !t.startsWith('-'))
    texts.forEach((t, i) => {
      if (OUTPUT_FLAG.test(t)) {
        push(named.files, texts[i + 1])
      }
    })
    if (/^(cd|set-location|sl|pushd|push-location)$/.test(name)) {
      if (bare[0] && known(bare[0])) {
        cwd = place(bare[0])
      }
    } else if (name === 'mkdir' || name === 'md') {
      bare.forEach((t) => push(named.folders, t))
    } else if (name === 'new-item' || name === 'ni') {
      const kind = after(texts, /^-(itemtype|type)$/i) ?? ''
      const values = new Set(
        texts.filter((_, i) => /^-(itemtype|type|value|target|name)$/i.test(texts[i - 1] ?? ''))
      )
      const paths = bare.filter((t) => !values.has(t))
      const leaf = after(texts, /^-name$/i)
      const all = leaf ? [`${paths[0] ?? '.'}/${leaf}`] : paths
      for (const path of all) {
        if (/^(junction|symboliclink|hardlink)$/i.test(kind)) {
          push(named.links, path)
        } else {
          push(/^directory$/i.test(kind) ? named.folders : named.files, path)
        }
      }
    } else if (name === 'ln') {
      push(named.links, bare.at(-1))
    } else if (name === 'mklink') {
      push(
        named.links,
        bare.find((t) => !/^\/[a-z]$/i.test(t))
      )
    } else if (name === 'touch') {
      bare.forEach((t) => push(named.files, t))
    } else if (WRITERS.test(name)) {
      const path = after(texts, /^-(filepath|path|literalpath)$/i) ?? bare[0]
      push(named.files, path)
    } else if (name === 'cp' || name === 'copy' || name === 'copy-item' || name === 'cpi') {
      push(named.files, after(texts, /^-destination$/i) ?? bare.at(-1))
    } else if (MOVES.test(name)) {
      const all = args.filter((w) => !w.text.startsWith('-')).map((w) => w.text)
      const to = after(texts, /^-(destination|newname)$/i) ?? all.at(-1)
      const from = all.filter((t) => t !== to)
      if (!to || !known(to) || from.length === 0 || !from.every(known)) {
        named.opaque = true
      } else {
        named.moves.push({ from: from.map(place), to: place(to) })
      }
    } else if (DELETERS.has(name)) {
      for (const target of deleteTargets(name, words.slice(1))) {
        if (!target.dynamic) {
          push(named.deletes, target.text)
        }
      }
    } else if (name === 'git') {
      const at = texts.findIndex((t) => t === 'clone' || t === 'worktree')
      const base = texts[0] === '-C' && texts[1] ? place(texts[1]) : cwd
      // The value of -b, -B or --reason is a name, not the new place.
      const rest = texts
        .slice(at + 1)
        .filter((t, i, all) => !t.startsWith('-') && !/^(-b|-B|--reason)$/.test(all[i - 1] ?? ''))
      const target = texts[at] === 'clone' ? rest[1] : rest[0] === 'add' ? rest[1] : undefined
      if (at !== -1 && target && known(target)) {
        named.folders.push(placeOf(target, base, shTemp))
      }
    } else if (
      name === 'cmd' ||
      name === 'bash' ||
      name === 'sh' ||
      name === 'powershell' ||
      name === 'pwsh'
    ) {
      const flag = texts.findIndex((t) => /^(\/c|\/k|-c|-lc|-command)$/i.test(t))
      if (flag !== -1) {
        const rest = texts.slice(flag + 1)
        const line = name === 'cmd' ? cmdLine(rest) : rest.join(' ')
        nested(line, name === 'powershell' || name === 'pwsh')
      }
    }
    // A script the line runs makes and removes its own files too.
    const script = scriptRun(words[0]?.text ?? '', name, texts)
    if (script && known(script)) {
      const text = call.readText(place(script))
      if (text !== null && text.length <= MAX_SCRIPT) {
        nested(text, /\.ps1$/i.test(script))
      }
    }
    segment.nested.forEach((text) => nested(text, powershell))
  }
  parseShell(plain).forEach(one)
  for (const match of plain.matchAll(/(?:\]::|\.)Delete\(\s*(?:'([^'\n]+)'|"([^"$\n]+)")/gi)) {
    push(named.deletes, match[1] ?? match[2])
  }
  return named
}

/** What this call makes, looked for before it runs. */
export function madeBy(call: MadeCall): Made {
  const input: Record<string, unknown> =
    typeof call.input === 'object' && call.input !== null ? { ...call.input } : {}
  let named: Named
  if (SHELL.has(call.tool) && typeof input.command === 'string') {
    named = readLine(input.command, call, call.tool === 'PowerShell', 0)
  } else {
    const file =
      call.tool === 'Write' && typeof input.file_path === 'string'
        ? placeOf(input.file_path, call.cwd, undefined)
        : null
    named = {
      folders: file ? [file.replace(/\/[^/]*$/, '')] : [],
      files: file ? [file] : [],
      deletes: [],
      moves: [],
      links: [],
      opaque: false
    }
  }
  const live = call.livePlaces.map((place) => placeOf(place, call.cwd, undefined))
  // Never a drive or a folder directly on one, never a live place, never a made-up stand-in name.
  const could = (path: string): boolean =>
    path.split('/').length >= 3 &&
    !path.includes(SOME_ITEM) &&
    !live.some((place) => isInside(path, place))
  const keep = new Set<string>()
  for (const path of named.folders) {
    const parts = path.split('/')
    for (let length = 3; length <= parts.length; length += 1) {
      const folder = parts.slice(0, length).join('/')
      if (call.exists(folder)) {
        continue
      }
      if (could(folder)) {
        keep.add(folder)
      }
      break
    }
  }
  for (const file of named.files) {
    if (could(file) && !call.exists(file)) {
      keep.add(file)
    }
  }
  const once = new Set(
    named.deletes.filter((path) => could(path) && !path.includes(NEW_PART) && !call.exists(path))
  )
  // What a move or a link puts at a new name was there before under another one, so it is not made.
  // Folders the call creates stay its own: the move or link is judged where it is read.
  const mine = (path: string): boolean => [...keep, ...once].some((own) => isInside(path, own))
  const brought = [
    ...named.links,
    ...named.moves
      .filter((move) => !move.from.every((from) => mine(from) || !call.exists(from)))
      .map((move) => move.to)
  ]
  const wasElsewhere = (path: string): boolean =>
    named.opaque || brought.some((at) => isInside(at, path) || isInside(path, at))
  for (const file of named.files) {
    if (wasElsewhere(file) && !named.folders.includes(file)) {
      keep.delete(file)
    }
  }
  for (const path of once) {
    if (wasElsewhere(path)) {
      once.delete(path)
    }
  }
  return { keep: [...keep], once: [...once] }
}
