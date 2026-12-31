// Full access only: whether every process a text stops is shown to be the job's own. Own means one
// it started itself, one whose command line runs from a folder of its own, or one whose number and
// start time it wrote into a file in such a folder. A literal process number never is.
import { plainCommand } from './full-access-text'
import { insideOwnFolder, type PathFacts } from './paths'
import type { Word } from './shell-parse'
import type { HoldContext } from './types'

const SOURCE = String.raw`(?:Get-CimInstance\s+(?:-ClassName\s+)?Win32_Process|gcim\s+Win32_Process|Get-WmiObject\s+Win32_Process|Get-Process|gps)\b[^|;\n{}]*`
const WHERE = String.raw`\|\s*(?:Where-Object|where|\?)\s*\{([^{}]*)\}\s*`
const EACH = String.raw`(?:\|\s*(?:ForEach-Object|foreach|%)\s*\{[^{}]*|\|\s*)`
const ITEM_FOLDER = /^i?\d{3}\b.{4,}/
const ID = /^\$(_|\w+)(?:\.(?:Id|ProcessId)|\[\d\])?$/i
// `Stop-Process $p` and `Stop-Process $p.Id`, without `-Id`.
const POSITIONAL = /^\S+(?:\s+-(?:Force|PassThru|Confirm:\S+))*\s+(\$\w+(?:\.Id)?)(?:\s|$)/i

const stopsSomething = (text: string): boolean =>
  /\b(stop-process|spps|taskkill|kill)\b|\.Kill\(/i.test(text)

/** Braces inside quotes are words, not blocks. */
const quietBraces = (text: string): string =>
  text.replace(/'[^'\n]*'|"[^"\n]*"/g, (quoted) => quoted.replace(/[{}|;]/g, ' '))

function ownPattern(pattern: string, facts: PathFacts): boolean {
  if (/(^|[\\/])\.\.([\\/]|$)/.test(pattern)) {
    return false
  }
  const fixed = pattern.replace(/^\*+/, '').split('*')[0]!
  if (/^[a-zA-Z]:[\\/]/.test(fixed)) {
    return insideOwnFolder(fixed.replace(/[^\\/]*$/, ''), facts)
  }
  const said = pattern.replaceAll('\\', '/').toLowerCase()
  return facts.ownFolders.some((folder) => {
    const leaf = folder.replaceAll('\\', '/').split('/').pop()?.toLowerCase() ?? ''
    return ITEM_FOLDER.test(leaf) && said.includes(leaf)
  })
}

/** A `Where-Object` block that only lets the job's own processes through. */
function ownFilter(block: string, facts: PathFacts): boolean {
  if (/-or\b|-not\b|-xor\b|!\s*[($]/i.test(block)) {
    return false
  }
  return block.split(/\s-and\s/i).some((clause) => {
    const found =
      /^\s*\(?\s*\$_\.(?:CommandLine|ExecutablePath)(?:\s+-like\s+|\.Contains\(\s*)(['"])(.*?)\1\s*\)*\s*$/i.exec(
        clause
      )
    return found !== null && ownPattern(found[2]!, facts)
  })
}

/** `$name` holds only processes that came through such a filter. */
function ownList(name: string, text: string, facts: PathFacts): boolean {
  const given = [...text.matchAll(new RegExp(`\\$${name}\\s*\\+?=(?!=)\\s*([^;\\n]*)`, 'gi'))]
  const shape = new RegExp(`^@?\\(?\\s*${SOURCE}${WHERE}\\)?\\s*$`, 'i')
  return (
    given.length > 0 &&
    given.every((match) => {
      const found = shape.exec(match[1]!.trim())
      return found !== null && ownFilter(found[1]!, facts)
    })
  )
}

/** The pid files read are the job's own, and nothing else is read for a process number. */
function ownPidFiles(text: string, facts: PathFacts): boolean {
  const reads = [
    ...text.matchAll(
      /\b(?:Get-Content|gc|Get-ChildItem|gci)\s+(?:-(?:LiteralPath|Path)\s+)?('[^'\n]*'|"[^"\n]*"|[^\s;|)]+)/gi
    )
  ].map((match) => match[1]!.replace(/^(['"])([\s\S]*)\1$/, '$2'))
  const pids = reads.filter((path) => /\.pid$/i.test(path) && !path.startsWith('$_'))
  return (
    pids.length > 0 &&
    pids.every(
      (path) =>
        /^[a-zA-Z]:[\\/]/.test(path) &&
        !/(^|[\\/])\.\.([\\/]|$)/.test(path) &&
        insideOwnFolder(path.replace(/[^\\/]*$/, ''), facts)
    )
  )
}

/** `$v` was started here, comes from an own list, or was checked against its recorded start time. */
function ownVariable(name: string, before: string, text: string, facts: PathFacts): boolean {
  const given = [...text.matchAll(new RegExp(`\\$${name}\\s*\\+?=(?!=)\\s*([^;\\n}]*)`, 'gi'))].map(
    (match) => match[1]!.trim()
  )
  const loops = [
    ...text.matchAll(new RegExp(`\\bforeach\\s*\\(\\s*\\$${name}\\s+in\\s+\\$(\\w+)\\s*\\)`, 'gi'))
  ].map((match) => match[1]!)
  if (given.length === 0) {
    return loops.length > 0 && loops.every((list) => ownList(list, text, facts))
  }
  if (loops.length > 0) {
    return false
  }
  const started =
    /^(?:Start-Process\b.*-PassThru\b|\[(?:System\.)?Diagnostics\.Process\]::Start\()/i
  if (given.every((value) => started.test(value))) {
    return true
  }
  const guard = new RegExp(
    `\\bif\\s*\\(\\s*\\$${name}\\s+-and\\s+\\$${name}\\.StartTime\\b[^{}]*-eq\\b[^{}]*\\)\\s*\\{[^{}]*$`,
    'i'
  )
  return (
    given.every((value) => /^Get-Process\s+-Id\b/i.test(value)) &&
    guard.test(before) &&
    !/-or\b/i.test(guard.exec(before)![0]) &&
    ownPidFiles(text, facts)
  )
}

/** `$_` inside a pipeline that began with the job's own processes. */
function ownPipeline(before: string, text: string, facts: PathFacts): boolean {
  const direct = new RegExp(`${SOURCE}${WHERE}${EACH}$`, 'i').exec(before)
  if (direct) {
    return ownFilter(direct[1]!, facts)
  }
  const listed = new RegExp(`\\$(\\w+)\\s*${EACH}$`, 'i').exec(before)
  return listed !== null && ownList(listed[1]!, text, facts)
}

/** True when the text stops processes and each one is shown to be the job's own. */
function stopsOwnProcesses(written: string, facts: PathFacts): boolean {
  const text = quietBraces(written.replaceAll('\\$', '$'))
  const stops = [
    ...text.matchAll(/(?<![.\w-])(?:stop-process|spps|taskkill|kill)(?![-\w])[^;\n|}]*/gi)
  ]
  const calls = [...text.matchAll(/(\$\w+)\.Kill\(/gi)]
  const each = (target: string, at: number): boolean => {
    const id = ID.exec(target)
    if (!id) {
      return false
    }
    const before = text.slice(0, at)
    return id[1] === '_'
      ? ownPipeline(before, text, facts)
      : ownVariable(id[1]!, before, text, facts)
  }
  const stopped = stops.every((stop) => {
    const line = stop[0]
    if (/\s-(?:Name|InputObject)\b|\s\/{1,2}(?:IM|FI)\b|,/i.test(line)) {
      return false
    }
    const ids = [...line.matchAll(/(?:\s-Id|\s\/{1,2}PID)\s+(\S+)/gi)].map((match) => match[1]!)
    if (ids.length > 0) {
      return ids.every((target) => each(target, stop.index))
    }
    const named = POSITIONAL.exec(line)
    if (named) {
      return each(named[1]!, stop.index)
    }
    // `... | Stop-Process`, `$p | Stop-Process`
    const before = text.slice(0, stop.index)
    const piped = /(\$\w+)\s*\|\s*$/.exec(before)
    if (piped) {
      return piped[1] === '$_' ? false : each(piped[1]!, stop.index)
    }
    return /\|\s*$/.test(before) && ownPipeline(before, text, facts)
  })
  return (
    stops.length + calls.length > 0 &&
    stopped &&
    calls.every((call) => each(`${call[1]}.Id`, call.index))
  )
}

/** A stop command that waits for nobody: what it names while it runs is the job's own. */
export function stopsOnlyOwn(name: string, args: readonly Word[], context: HoldContext): boolean {
  if (!/^(kill|pkill|killall|taskkill|stop-process|spps)$/.test(name)) {
    return false
  }
  // Full access names which process in PowerShell, so starting some other one is not enough.
  if (context.fullAccess && /^(taskkill|stop-process|spps)$/.test(name)) {
    return (
      context.ownKills === true &&
      args.every((a) => a.dynamic || a.text.startsWith('-') || /^\/{1,2}(t|f|pid)$/i.test(a.text))
    )
  }
  return (
    context.startedHere &&
    args.every((a) => a.dynamic || a.text.startsWith('-') || /^\/[a-z]$/i.test(a.text))
  )
}

/** `stopsOwnProcesses` for a command as written. */
export const ownKillsOf = (text: string, context: HoldContext): boolean =>
  stopsSomething(text) &&
  stopsOwnProcesses(plainCommand(text, { ...context, keepBlocks: true }, true), context)
