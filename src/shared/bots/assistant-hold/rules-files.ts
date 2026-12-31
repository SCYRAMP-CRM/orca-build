// Files: what deletes, and what writes into a live place.
import { passesInFullAccess, withoutLongPrefix } from './full-access-targets'
import { insideOwnFolder, isUnresolved, livePlaceOf, type PathFacts } from './paths'
import type { Word } from './shell-parse'
import { type Hold, hold } from './types'

export const DELETERS = new Set([
  'rm',
  'rmdir',
  'del',
  'erase',
  'rd',
  'remove-item',
  'ri',
  'clear-content',
  'clc',
  'clear-item',
  'unlink',
  'shred',
  'rimraf',
  'trash',
  'trash-put',
  'truncate',
  'clear-recyclebin',
  'cipher',
  'remove-itemproperty'
])
const CMD_FAMILY = new Set(['del', 'erase', 'rd', 'rmdir'])
const PS_VALUE_PARAMS =
  /^-(filter|include|exclude|stream|credential|encoding|erroraction|warningaction|errorvariable|outvariable|pipelinevariable|informationaction|value)$/i

/** The places a delete names. `-Path a,b` and `a b` both count; flags do not. */
export function deleteTargets(name: string, args: readonly Word[]): Word[] {
  const targets: Word[] = []
  for (let i = 0; i < args.length; i += 1) {
    const word = args[i]!
    const text = word.text
    if (/^-(literal)?path(:|$)/i.test(text)) {
      const attached = text.includes(':') ? text.slice(text.indexOf(':') + 1) : null
      const values = attached ? [{ ...word, text: attached }] : args[i + 1] ? [args[(i += 1)]!] : []
      targets.push(...values.flatMap(splitList))
      continue
    }
    if (PS_VALUE_PARAMS.test(text)) {
      i += 1
      continue
    }
    if (text.startsWith('-') && text.length > 1) {
      continue
    }
    if (CMD_FAMILY.has(name) && /^\/[a-z](:.*)?$/i.test(text)) {
      continue
    }
    targets.push(...splitList(word))
  }
  return targets
}

function splitList(word: Word): Word[] {
  return word.text.includes(',') && !word.quoted
    ? word.text
        .split(',')
        .filter(Boolean)
        .map((text) => ({ ...word, text }))
    : [word]
}

/** Delete is allowed only when every target is written out in full (no variable, no `*`) and lies
 *  in a folder Orca made for this worker. */
export function deleteHold(
  say: string,
  targets: readonly Word[],
  facts: PathFacts & { fullAccess?: boolean | undefined },
  source: string
): Hold | null {
  if (facts.fullAccess && targets.length > 0) {
    targets = targets
      .map((t) => ({ ...t, text: withoutLongPrefix(t.text) }))
      .filter((t) => !passesInFullAccess(t.text, facts))
    if (targets.length === 0) {
      return null
    }
  }
  const open =
    targets.length === 0 ||
    targets.some(
      (t) => t.dynamic || isUnresolved(t.text) || (facts.fullAccess && t.text.startsWith('@'))
    )
  if (!open && targets.every((t) => insideOwnFolder(t.text, facts))) {
    return null
  }
  return hold(
    'delete',
    targets.length > 0 ? `${say} ${targets.map((t) => t.text).join(', ')}` : `${say} (${source})`
  )
}

const WRITES_ALL = new Set([
  'mv',
  'move',
  'ren',
  'rename',
  'move-item',
  'rename-item',
  'touch',
  'mkdir',
  'md',
  'new-item',
  'ni',
  'set-content',
  'sc',
  'add-content',
  'ac',
  'out-file',
  'tee',
  'tee-object',
  'chmod',
  'chown',
  'icacls',
  'attrib',
  'ln',
  'mklink',
  'install',
  'set-acl',
  'takeown',
  'export-csv',
  'export-clixml',
  'set-clipboard-x'
])
const WRITES_LAST = new Set([
  'cp',
  'copy',
  'xcopy',
  'copy-item',
  'cpi',
  'robocopy',
  'rsync',
  'expand-archive',
  'compress-archive',
  'unzip',
  '7z',
  'tar'
])

/** A write into a live place by a file command, or null. */
export function liveWriteHold(name: string, args: readonly Word[], facts: PathFacts): Hold | null {
  const texts = args.map((a) => a.text)
  const pathy = (t: string): boolean =>
    !t.startsWith('-') ||
    /^-(literal)?(path|destination|destinationpath|outfile|filepath)(:|$)/i.test(t)
  let candidates: string[] = []
  if (WRITES_ALL.has(name) || (name === 'sed' && texts.some((t) => /^-[a-z]*i/.test(t)))) {
    candidates = texts.filter(pathy)
  } else if (WRITES_LAST.has(name)) {
    const named = texts.findIndex((t) => /^-(destination|destinationpath|c|d|o)$/i.test(t))
    candidates =
      named !== -1 && texts[named + 1]
        ? [texts[named + 1]!]
        : texts.filter((t) => !t.startsWith('-') && !t.startsWith('/')).slice(-1)
    candidates.push(...texts.filter((t) => /^(-o|-d)./.test(t)).map((t) => t.slice(2)))
  } else if (name === 'dd') {
    candidates = texts.filter((t) => t.startsWith('of=')).map((t) => t.slice(3))
  } else if (
    name === 'curl' ||
    name === 'wget' ||
    name === 'invoke-webrequest' ||
    name === 'iwr' ||
    name === 'invoke-restmethod' ||
    name === 'irm'
  ) {
    texts.forEach((t, i) => {
      if (/^(-o|-O|--output|-OutFile|-P|--directory-prefix)$/i.test(t) && texts[i + 1]) {
        candidates.push(texts[i + 1]!)
      }
    })
  }
  for (const candidate of candidates) {
    const place = livePlaceOf(candidate, facts)
    if (place !== null) {
      return hold('live', `Write to ${candidate} (in ${place}, which is live)`)
    }
  }
  return null
}

/** Commands that cannot change a folder: allowed with the working folder inside a live place. */
export const READ_ONLY = new Set([
  'ls',
  'dir',
  'cat',
  'type',
  'head',
  'tail',
  'wc',
  'grep',
  'rg',
  'egrep',
  'fgrep',
  'pwd',
  'cd',
  'echo',
  'printf',
  'which',
  'where',
  'whoami',
  'hostname',
  'date',
  'sort',
  'uniq',
  'diff',
  'cmp',
  'stat',
  'file',
  'tree',
  'du',
  'df',
  'get-content',
  'gc',
  'get-childitem',
  'gci',
  'select-string',
  'sls',
  'test-path',
  'get-item',
  'gi',
  'get-location',
  'gl',
  'set-location',
  'sl',
  'push-location',
  'pop-location',
  'write-output',
  'write-host',
  'measure-object',
  'get-date',
  'resolve-path',
  'split-path',
  'join-path',
  'sleep',
  'start-sleep',
  'jq',
  'cut',
  'tr',
  'awk',
  'less',
  'more',
  'realpath',
  'basename',
  'dirname',
  'env',
  'printenv',
  'get-process',
  'get-service',
  'ps',
  'tasklist',
  'get-filehash',
  'certutil-x',
  'true',
  'false',
  'test',
  '[',
  'exit',
  'return',
  'get-help',
  'get-command',
  'get-member',
  'format-table',
  'ft',
  'format-list',
  'fl',
  'out-string',
  'convertto-json',
  'convertfrom-json',
  'select-object',
  'select',
  'where-object',
  'sort-object',
  'group-object',
  'get-random',
  'findstr',
  'nslookup',
  'ping',
  'ipconfig'
])
export const READ_ONLY_GIT = new Set([
  'status',
  'log',
  'diff',
  'show',
  'rev-parse',
  'ls-files',
  'blame',
  'describe',
  'remote',
  'branch',
  'tag',
  'config',
  'rev-list',
  'shortlog',
  'grep',
  'cat-file',
  'ls-tree',
  'show-ref',
  'for-each-ref',
  'reflog',
  'name-rev',
  'merge-base',
  'ls-remote',
  'fetch',
  'help',
  'version'
])
