// Full access only: rewrites a command so that what it plainly does can be seen. Literal variables,
// aliases and joined strings are put in place, and script blocks are cut into commands. It never runs
// or expands anything, and what it cannot work out stays as it was written.
import {
  dropBodies,
  liftBodies,
  openLoops,
  type TempDirs,
  tempShapes,
  tempVariables
} from './full-access-temp'
import { normalizePath } from './paths'

export type TextFacts = {
  cwd: string
  scriptDir?: string | undefined
  /** The text of a file a line sources, so its plain assignments are known. */
  readText: (path: string) => string | null
  tempDirs?: TempDirs | undefined
  /** Takes the files this text makes under new names (`mktemp`): they are the job's own. */
  fresh?: string[] | undefined
  /** Leaves loops and blocks as written. */
  keepBlocks?: boolean | undefined
}

type Values = Map<string, string[]>

const QUOTE_INSIDE = '\uE000'

const LITERAL = String.raw`(?:'[^'\n]*'|"[^"$\x60\n]*")`
const START = String.raw`(?<=^|[;\n{(]|&&|\bthen\s|\bdo\s)[ \t]*`
const END = String.raw`(?=[ \t]*(?:$|[;\n})#]|&&|\|\|))`
const unquote = (text: string): string => text.replace(/^(['"])([\s\S]*)\1$/, '$2')

/** `'Remove-'+'Item'` is `'Remove-Item'`, and `('x')` is `'x'`. */
function joinLiterals(text: string): string {
  let out = text
  const pair = new RegExp(`(${LITERAL})[ \\t]*\\+[ \\t]*(${LITERAL})`, 'g')
  for (let i = 0; i < 8; i += 1) {
    const next = out.replace(pair, (_, a: string, b: string) => `'${unquote(a)}${unquote(b)}'`)
    if (next === out) {
      break
    }
    out = next
  }
  return out.replace(new RegExp(`(?<![\\w\\]])\\((${LITERAL})\\)`, 'g'), '$1')
}

/** Puts known values in place of `$x`, `${x}` and `@x`, never inside single quotes. */
function substitute(text: string, values: Values): string {
  if (values.size === 0) {
    return text
  }
  let out = ''
  let quote: string | null = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (quote === "'") {
      quote = ch === "'" ? null : quote
      out += ch
      continue
    }
    if (ch === '"') {
      quote = quote ? null : '"'
    } else if (ch === "'" && !quote) {
      quote = "'"
    } else if (ch === '$' || (ch === '@' && !quote)) {
      const name = /^[$@](\{)?([A-Za-z_]\w*)(\})?/.exec(text.slice(i))
      const value = name ? values.get(name[2]!.toLowerCase()) : undefined
      const assigned = name && /^[ \t]*\+?=(?!=)/.test(text.slice(i + name[0].length))
      if (name && value && !assigned && Boolean(name[1]) === Boolean(name[3])) {
        out += quote ? value.join(' ') : value.map((v) => `'${v.replaceAll("'", "''")}'`).join(' ')
        i += name[0].length - 1
        continue
      }
    }
    out += ch
  }
  return out
}

const PS_ASSIGN = new RegExp(`${START}\\$([A-Za-z_]\\w*)[ \\t]*=[ \\t]*([^;\\n]*)`, 'g')
const SH_ASSIGN = new RegExp(
  `${START}(?:(?:export|local)[ \\t]+)?([A-Za-z_]\\w*)=(${LITERAL}|"[^"\\x60\\n]*"|[^\\s;'"\`()|&{}]+)${END}`,
  'g'
)

/** The plain assignments of a text, in order; a name given something unknown is forgotten. */
function assignments(text: string, values: Values): void {
  const found: { at: number; name: string; raw: string; shell: boolean }[] = []
  for (const m of text.matchAll(PS_ASSIGN)) {
    found.push({ at: m.index, name: m[1]!, raw: m[2]!.trim(), shell: false })
  }
  for (const m of text.matchAll(SH_ASSIGN)) {
    found.push({ at: m.index, name: m[1]!, raw: m[2]!, shell: true })
  }
  const seen = new Set<string>()
  for (const { name, raw, shell } of found.sort((a, b) => a.at - b.at)) {
    const key = name.toLowerCase()
    let value = joinLiterals(substitute(raw, values)).trim()
    // `d=$x/y` is one word though the value was put in with quotes of its own.
    if (shell && !/^['"]/.test(raw) && /['"]/.test(value)) {
      value = value.replace(/['"]/g, '')
    }
    // `"$W\inst\$Profile"` keeps what is known of it, so where it starts can still be told.
    if (/^"[^"`]*"$/.test(value) && !shell && /^"[a-zA-Z]:[\\/]/.test(value)) {
      value = `'${value.slice(1, -1).replaceAll("'", "''")}'`
    }
    const list = new RegExp(`^${LITERAL}(?:[ \\t]*,[ \\t]*${LITERAL})*$`).test(value)
      ? [...value.matchAll(new RegExp(LITERAL, 'g'))].map((m) => unquote(m[0]))
      : shell && !/[$`]/.test(value)
        ? [unquote(value)]
        : null
    // Two different values on one line: which one holds at a later command is not known.
    if (list && !(seen.has(key) && values.get(key)?.join('\0') !== list.join('\0'))) {
      values.set(key, list)
    } else {
      values.delete(key)
    }
    seen.add(key)
  }
}

function sourcedValues(text: string, facts: TextFacts, values: Values): void {
  const sourced = new RegExp(`${START}(?:source|\\.)[ \\t]+(${LITERAL}|[^\\s;'"&|]+)`, 'g')
  for (const match of text.matchAll(sourced)) {
    const path = unquote(substitute(match[1]!, values))
    const body = facts.readText(normalizePath(path, facts.cwd))
    if (body !== null && body.length < 20_000) {
      assignments(withoutComments(body), values)
    }
  }
}

/** `Join-Path 'a' 'b'` with both written out is `'a/b'`. */
const joinPaths = (text: string): string =>
  text.replace(
    new RegExp(`\\(\\s*Join-Path\\s+(${LITERAL})\\s+(${LITERAL})\\s*\\)`, 'gi'),
    (_, a: string, b: string) => `'${unquote(a).replace(/[\\/]$/, '')}/${unquote(b)}'`
  )

/** `Set-Alias z Remove-Item`, `alias g=git`, `git config alias.p push`: the later use reads as meant. */
function applyAliases(text: string): string {
  let out = text
  const named: [string, string][] = []
  const ps =
    /\b(?:set-alias|new-alias|sal|nal)[ \t]+(?:-name[ \t]+)?['"]?([\w-]+)['"]?[ \t]+(?:-value[ \t]+)?('[^'\n]*'|"[^"\n]*"|[^\s;|]+)/gi
  for (const m of text.matchAll(ps)) {
    named.push([m[1]!, m[2]!])
  }
  for (const m of text.matchAll(
    /\bnew-item\b[^\n;|]*?\balias:([\w-]+)['"]?[ \t]+-value[ \t]+['"]?([\w-]+)/gi
  )) {
    named.push([m[1]!, m[2]!])
  }
  for (const m of text.matchAll(/\balias[ \t]+([\w-]+)=('[^'\n]*'|"[^"\n]*"|[^\s;|]+)/g)) {
    named.push([m[1]!, unquote(m[2]!)])
  }
  for (const [name, value] of named) {
    const use = new RegExp(`(^|[;\\n&|{(][ \\t]*)${name}(?=$|[ \\t;\\n&|})])`, 'g')
    out = out.replace(use, (_, lead: string) => `${lead}${value}`)
  }
  for (const m of text.matchAll(/\bgit\b[^\n;|&]*?\balias\.([\w-]+)[= \t]+['"]?!?([a-z-]+)/g)) {
    // `git -c alias.p=push p`: the use follows on the same line.
    out = out.replace(
      new RegExp(`(\\balias\\.${m[1]}=['"]?${m[2]}['"]?[ \\t]+)${m[1]}(?=$|[ \\t;\\n&|])`, 'g'),
      `$1&& git ${m[2]}`
    )
    out = out.replace(new RegExp(`\\bgit[ \\t]+${m[1]}(?=$|[ \\t;\\n&|])`, 'g'), `git ${m[2]}`)
  }
  return out
}

/** Puts `{ } @( <# #>` outside quotes on their own lines, so what a block holds is read. */
function cutBlocks(text: string): string {
  let out = ''
  let quote: string | null = null
  let variable = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (quote) {
      quote = ch === quote ? null : quote
      out += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      out += ch
    } else if (ch === '$' && text[i + 1] === '{') {
      variable += 1
      out += '${'
      i += 1
    } else if (ch === '}' && variable > 0) {
      variable -= 1
      out += ch
    } else if (ch === '@' && (text[i + 1] === '(' || text[i + 1] === '{')) {
      out += '\n'
      i += 1
    } else if (ch === '{' && !/^\{[\w,.+-]*\}/.test(text.slice(i))) {
      out += '\n'
    } else if (ch === '}') {
      out += '\n'
    } else if (ch === ')') {
      // `@(git push)`: the bracket is not part of the last word.
      out += ' )'
    } else {
      out += ch
    }
  }
  return out
}

/** Drops `# comments`, whose apostrophes would otherwise open a quote that never closes. */
function withoutComments(text: string): string {
  let out = ''
  let quote: string | null = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (quote) {
      quote = ch === quote ? null : quote
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '#' && (i === 0 || /[\s;]/.test(text[i - 1]!)) && text[i + 1] !== '!') {
      const end = text.indexOf('\n', i)
      i = (end === -1 ? text.length : end) - 1
      continue
    }
    out += ch
  }
  return out
}

/** The command with what is written in it put in plain sight. */
export function plainCommand(text: string, facts: TextFacts, powershell: boolean): string {
  const lifted = liftBodies(text)
  let out = lifted.text
  if (powershell) {
    out = out
      .replace(/<#[\s\S]*?#>/g, ' ')
      .replace(/`\r?\n/g, ' ')
      .replace(/(?<=[A-Za-z])`(?=[A-Za-z])/g, '')
      .replace(/\$using:/gi, '$')
      // A quote written inside a string (`"`) must not read as the end of it.
      .replace(/"(?:`[\s\S]|""|[^"`])*"/g, (text) => text.replaceAll('`"', QUOTE_INSIDE))
      .replace(/\$\(\s*'([^'"$\n]*)'\s*\)/g, '$1')
  }
  if (facts.scriptDir) {
    const dir = `'${facts.scriptDir.replaceAll("'", "''")}'`
    out = out
      .replace(/Split-Path\s+(-Parent\s+)?\$(MyInvocation\.MyCommand\.Path|PSCommandPath)/gi, dir)
      .replace(
        /"\$\(\s*cd\s+"\$\(dirname\s+"\$\{?(0|BASH_SOURCE\[0\])\}?"\)"\s*&&\s*pwd\s*\)"/g,
        dir
      )
      .replace(/"?\$\(dirname\s+"?\$0"?\)"?/g, dir)
      .replace(/\$\{?PSScriptRoot\}?/gi, facts.scriptDir)
  }
  const values: Values = new Map()
  out = withoutComments(out)
  out = tempVariables(out, facts.tempDirs, powershell, values, facts.fresh ?? [])
  out = joinLiterals(tempShapes(out, powershell))
  sourcedValues(out, facts, values)
  assignments(out, values)
  out = joinPaths(joinLiterals(substitute(out, values)))
  if (!facts.keepBlocks) {
    out = cutBlocks(applyAliases(openLoops(out, powershell, substitute)))
  }
  out = out.replaceAll(QUOTE_INSIDE, '\\"')
  return dropBodies(out, lifted.bodies, (body) => substitute(body, values))
}
