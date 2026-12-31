// The folders a job makes for itself: what it then changes or deletes there is its own business.
// A folder counts only when it did not exist before the call that makes it.
import { plainCommand } from './full-access-text'
import { isInside, isUnresolved, normalizePath } from './paths'
import { stripPrefixes } from './prefixes'
import { commandName, parseShell } from './shell-parse'

export type MadeFoldersCall = {
  tool: string
  input: unknown
  cwd: string
  livePlaces: readonly string[]
  exists: (path: string) => boolean
  readText: (path: string) => string | null
}

const SHELL = new Set(['Bash', 'PowerShell'])

/** The folders a command line names to be made. */
function namedByCommand(command: string, call: MadeFoldersCall): string[] {
  const plain = plainCommand(command, call, call.tool === 'PowerShell')
  const named: string[] = []
  let cwd = call.cwd
  for (const segment of parseShell(plain)) {
    const { words } = stripPrefixes(segment.words)
    const name = commandName(words[0]?.text ?? '')
    const args = words.slice(1).filter((w) => !w.dynamic && !isUnresolved(w.text))
    const texts = args.map((w) => w.text)
    const bare = texts.filter((t) => !t.startsWith('-'))
    const add = (path: string | undefined): void => {
      if (path) {
        named.push(normalizePath(path, cwd))
      }
    }
    if (/^(cd|set-location|sl|pushd|push-location)$/.test(name)) {
      if (bare[0]) {
        cwd = normalizePath(bare[0], cwd)
      }
    } else if (name === 'mkdir' || name === 'md') {
      bare.forEach(add)
    } else if (
      (name === 'new-item' || name === 'ni') &&
      texts.some((t) => /^directory$/i.test(t))
    ) {
      bare.filter((t) => !/^directory$/i.test(t)).forEach(add)
    } else if (name === 'git') {
      const at = texts.findIndex((t) => t === 'clone' || t === 'worktree')
      const base = texts[0] === '-C' && texts[1] ? normalizePath(texts[1], cwd) : cwd
      const rest = texts.slice(at + 1).filter((t) => !t.startsWith('-'))
      const target = texts[at] === 'clone' ? rest[1] : rest[0] === 'add' ? rest[1] : undefined
      if (at !== -1 && target) {
        named.push(normalizePath(target, base))
      }
    }
  }
  return named
}

/** The topmost folder of each named path that is not there yet. */
export function foldersMadeBy(call: MadeFoldersCall): string[] {
  const input: Record<string, unknown> =
    typeof call.input === 'object' && call.input !== null ? { ...call.input } : {}
  const named =
    SHELL.has(call.tool) && typeof input.command === 'string'
      ? namedByCommand(input.command, call)
      : call.tool === 'Write' && typeof input.file_path === 'string'
        ? [normalizePath(input.file_path, call.cwd).replace(/\/[^/]*$/, '')]
        : []
  const live = call.livePlaces.map((place) => normalizePath(place, call.cwd))
  const made = new Set<string>()
  for (const path of named) {
    const parts = path.split('/')
    // Never a drive or a folder directly on one.
    for (let length = 3; length <= parts.length; length += 1) {
      const folder = parts.slice(0, length).join('/')
      if (call.exists(folder)) {
        continue
      }
      if (!live.some((place) => isInside(folder, place))) {
        made.add(folder)
      }
      break
    }
  }
  return [...made]
}
