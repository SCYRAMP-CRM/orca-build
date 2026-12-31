// Reads a shell call and says whether any part of it must wait for the owner's yes.
import { insideOwnFolder, isUnresolved, livePlaceOf, normalizePath, type PathFacts } from './paths'
import {
  DELETERS,
  READ_ONLY,
  READ_ONLY_GIT,
  deleteHold,
  deleteTargets,
  liveWriteHold
} from './rules-files'
import { stripPrefixes } from './prefixes'
import { gitHold } from './rules-git'
import { networkHold } from './rules-network'
import { isDatabaseTool, migrationHold, sqlDeletes, toolHold } from './rules-tools'
import { AGENT_PROGRAMS } from './tool-names'
import { interpreterHold } from './rules-interpreters'
import { actSegmentHold, actTextHold } from './full-access-acts'
import { plainCommand } from './full-access-text'
import { type Segment, type Word, commandName, parseShell } from './shell-parse'
import { type Hold, type HoldContext, MAX_COMMAND_CHARS, MAX_DEPTH, hold, redact } from './types'

const REDIRECT_NOWHERE = /^(\/dev\/null|nul|\$null|\/dev\/stderr|\/dev\/stdout)$/i

export function analyzeCommandLine(text: string, context: HoldContext): Hold | null {
  if (context.fullAccess) {
    return analyzeInFullAccess(text, context)
  }
  if (text.length > MAX_COMMAND_CHARS) {
    return hold('unknown', 'Run a command longer than 20,000 characters, which Orca will not read')
  }
  if (context.depth > MAX_DEPTH) {
    return hold('unknown', 'Run a command nested too deep to read')
  }
  const segments = parseShell(text)
  const startedHere =
    context.startedHere ||
    segments.some(
      (s) => s.background || s.words.some((w) => /^(start-process|start-job|saps)$/i.test(w.text))
    )
  let current: HoldContext = { ...context, startedHere }
  for (const segment of segments) {
    const found = segmentHold(segment, current)
    if (found) {
      return found
    }
    const moved = changedFolder(segment)
    if (moved) {
      current = { ...current, cwd: normalizePath(moved, current.cwd) }
    }
  }
  return null
}

/** Full access: the same rules over the command with its plain values put in, without the holds that
 *  only say "Orca cannot read this", and with the steps those would have hidden. */
function analyzeInFullAccess(text: string, context: HoldContext): Hold | null {
  if (context.depth > MAX_DEPTH) {
    return null
  }
  const powershell = context.powershell === true
  const fresh: string[] = []
  const plain = plainCommand(text, { ...context, fresh }, powershell)
  const segments = parseShell(plain)
  const startedHere =
    context.startedHere ||
    segments.some(
      (s) => s.background || s.words.some((w) => /^(start-process|start-job|saps)$/i.test(w.text))
    )
  let current: HoldContext = {
    ...context,
    startedHere,
    ownFolders: [...context.ownFolders, ...fresh],
    shTemp: powershell ? undefined : (context.tempDirs?.tmp ?? context.tempDirs?.temp)
  }
  const act = actTextHold(plain, current, analyzeCommandLine, powershell, text)
  if (act) {
    return act
  }
  for (const segment of segments) {
    const known = actSegmentHold(segment, current, analyzeCommandLine)
    if (known) {
      return known
    }
    const found = segmentHold(segment, current)
    if (found && found.kind !== 'unknown') {
      return found
    }
    // A folder only known while it runs is not one of the job's own.
    const moved = changedFolder(segment)
    if (moved !== undefined) {
      current = { ...current, cwd: normalizePath(moved ?? '/unknown-folder', current.cwd) }
    }
  }
  return null
}

/** `cd x` changes the folder the next commands run in. */
function changedFolder(segment: Segment): string | null | undefined {
  const { words } = stripPrefixes(segment.words)
  const name = commandName(words[0]?.text ?? '')
  if (!/^(cd|chdir|pushd|set-location|sl|push-location)$/.test(name)) {
    return undefined
  }
  const target = words.slice(1).find((w) => !w.text.startsWith('-') && !/^\/[a-z]$/i.test(w.text))
  return target ? (target.dynamic ? null : target.text) : undefined
}

function say(segment: Segment, max = 140): string {
  const source = redact(segment.source)
  return source.length > max ? `${source.slice(0, max - 1)}…` : source
}

function redirectHold(segment: Segment, facts: PathFacts): Hold | null {
  for (const { op, target } of segment.redirects) {
    if (!op.startsWith('>') || REDIRECT_NOWHERE.test(target.text) || target.dynamic) {
      continue
    }
    const place = livePlaceOf(target.text, facts)
    if (place !== null) {
      return hold('live', `Write to ${target.text} (in ${place}, which is live)`)
    }
  }
  return null
}

function segmentHold(segment: Segment, context: HoldContext): Hold | null {
  for (const text of segment.nested) {
    const found = analyzeCommandLine(text, { ...context, depth: context.depth + 1 })
    if (found) {
      return found
    }
  }
  const redirect = redirectHold(segment, context)
  if (redirect) {
    return redirect
  }
  const { words } = stripPrefixes(segment.words)
  if (words.length === 0) {
    return null
  }
  const head = words[0]!
  const name = commandName(head.text)
  const args = words.slice(1)
  const texts = args.map((a) => a.text)
  if (head.dynamic || /^[$%]/.test(head.text) || head.text.includes('$(')) {
    return hold(
      'unknown',
      `Run a command whose name is only known while it runs (${say(segment, 60)})`
    )
  }
  if (AGENT_PROGRAMS.has(name)) {
    return hold('unknown', `Start another agent program (${name}) outside Orca`)
  }
  if (
    name === 'eval' ||
    name === 'iex' ||
    name === 'invoke-expression' ||
    name === 'invoke-command' ||
    name === 'icm'
  ) {
    return hold('unknown', `Run text as a command with ${name}`)
  }
  if (
    texts.some(
      (t, i) =>
        /^-(e|ec|enc|encodedcommand)$/i.test(t) &&
        /^(powershell|pwsh)$/.test(name) &&
        i < texts.length - 1
    )
  ) {
    return hold('unknown', 'Run an encoded PowerShell command, which Orca cannot read')
  }
  const liveCwd = livePlaceOf(context.cwd, context)
  if (liveCwd !== null && !READ_ONLY.has(name) && !versionProbe(texts) && !gitReads(name, texts)) {
    return hold('live', `Run ${name} with its working folder inside a live place (${liveCwd})`)
  }
  if (name === 'start-process' || name === 'saps') {
    return startProcessHold(args, context)
  }
  const interpreted = interpreterHold(name, args, segment, context, analyzeCommandLine)
  if (interpreted) {
    return interpreted
  }
  if (name === 'xargs') {
    const rest = args.filter(
      (a, i, all) =>
        !(a.text.startsWith('-') && !all.slice(0, i).some((b) => !b.text.startsWith('-')))
    )
    return rest.length > 0
      ? analyzeCommandLine(rest.map((w) => quoteWord(w)).join(' '), {
          ...context,
          depth: context.depth + 1
        })
      : null
  }
  if (name === 'git') {
    const found = gitHold(args, context, say(segment))
    if (found) {
      return found
    }
  }
  if (DELETERS.has(name) || (name === 'cipher' && !texts.some((t) => /^\/w/i.test(t)))) {
    if (name !== 'cipher' || texts.some((t) => /^\/w/i.test(t))) {
      return deleteHold('Delete', deleteTargets(name, args), context, say(segment))
    }
  }
  if (name === 'find' || name === 'fd') {
    const del = texts.some(
      (t) =>
        /^-(delete|exec|execdir|ok)$/.test(t) &&
        (t === '-delete' ||
          /^(rm|del|rmdir|unlink|shred|remove-item)/i.test(texts[texts.indexOf(t) + 1] ?? ''))
    )
    if (del) {
      const roots = args
        .filter((a) => !a.text.startsWith('-') && !a.text.startsWith('('))
        .slice(0, 1)
      const stop = args.findIndex((a) => a.text.startsWith('-'))
      const dirs = stop === -1 ? roots : args.slice(0, stop)
      return deleteHold('Delete files found in', dirs.length > 0 ? dirs : [], context, say(segment))
    }
  }
  if (name === 'robocopy' && texts.some((t) => /^\/(mir|purge)$/i.test(t))) {
    return deleteHold(
      'Mirror over (deletes extra files in)',
      args.filter((a) => !a.text.startsWith('/')).slice(1, 2),
      context,
      say(segment)
    )
  }
  if (isDatabaseTool(name) || (name === 'sqlite3' && sqlDeletes(texts.join(' ')))) {
    return hold(
      sqlDeletes(texts.join(' ')) ? 'delete' : 'live',
      `Run a database command (${say(segment, 100)})`
    )
  }
  const migration = migrationHold(
    name,
    args.map((a) => a.text)
  )
  if (migration) {
    return migration
  }
  if (
    (/^(npm|pnpm|yarn)$/.test(name) && texts[0] === 'prisma') ||
    (name === 'pnpm' && texts[0] === 'exec')
  ) {
    return null
  }
  if (
    /^(kill|pkill|killall|taskkill|stop-process|spps)$/.test(name) &&
    context.startedHere &&
    args.every((a) => a.dynamic || a.text.startsWith('-') || /^\/[a-z]$/i.test(a.text))
  ) {
    return null
  }
  const network = networkHold(name, args)
  if (network) {
    return network
  }
  const tool = toolHold(
    name,
    args.map((a) => a.text)
  )
  if (tool) {
    return tool
  }
  const write = liveWriteHold(name, args, context)
  if (write) {
    return write
  }
  return null
}

const versionProbe = (texts: readonly string[]): boolean =>
  texts.length === 1 && /^(-v|-V|--version|--help|-h)$/.test(texts[0]!)

function gitReads(name: string, texts: readonly string[]): boolean {
  if (name !== 'git') {
    return false
  }
  const sub = texts.find(
    (t, i) => !t.startsWith('-') && !(i > 0 && /^(-C|-c)$/.test(texts[i - 1]!))
  )
  return sub !== undefined && READ_ONLY_GIT.has(sub.toLowerCase())
}

const quoteWord = (word: Word): string =>
  /^[\w@%+=:,./\\-]+$/.test(word.text) ? word.text : `'${word.text.replaceAll("'", "''")}'`

function startProcessHold(args: readonly Word[], context: HoldContext): Hold | null {
  const texts = args.map((a) => a.text)
  if (texts.some((t) => /^-verb$/i.test(t)) && texts.some((t) => /^runas$/i.test(t))) {
    return hold('live', 'Start a program as administrator')
  }
  const file = texts.findIndex((t) => /^-(filepath|f)$/i.test(t))
  const list = texts.findIndex((t) => /^-(argumentlist|args)$/i.test(t))
  const program = file !== -1 ? texts[file + 1] : texts.find((t) => !t.startsWith('-'))
  if (!program) {
    return null
  }
  const rest =
    list !== -1
      ? texts.slice(list + 1)
      : texts.slice(texts.indexOf(program) + 1).filter((t) => !t.startsWith('-'))
  const line = [
    program,
    ...rest
      .join(' ')
      .split(',')
      .map((t) => t.trim())
  ].join(' ')
  return analyzeCommandLine(line, { ...context, depth: context.depth + 1, startedHere: true })
}

export { insideOwnFolder, isUnresolved, normalizePath }
