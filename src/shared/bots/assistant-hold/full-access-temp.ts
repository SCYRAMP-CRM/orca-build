// Full access only: the temporary files of ordinary work. Puts the shared temp folder in place of
// its variables, names what mktemp and its like will make, and takes apart what would hide which
// files a line deletes: traps, loops and listings piped into a delete. Nothing is run.

/** The temp variables of the job's own programs, as Orca started them. */
export type TempDirs = {
  temp?: string | undefined
  tmp?: string | undefined
  tmpdir?: string | undefined
}

export type Seeds = Map<string, string[]>

/** Stands for "some file in here": never a name a job made, so only the folder decides. */
export const SOME_ITEM = '__orcaitem__'
/** Stands for a part of a name that is new every time (`$$`, a random number, a new id). */
export const NEW_PART = '__orcanew__'

const BODY = /^__orcabody(\d+)__$/gm

/** Takes heredoc and here-string bodies out, so their quotes do not confuse the line around them. */
export function liftBodies(text: string): {
  text: string
  bodies: { body: string; expands: boolean }[]
} {
  const bodies: { body: string; expands: boolean }[] = []
  const lift = (body: string, expands: boolean): string =>
    `__orcabody${bodies.push({ body, expands }) - 1}__`
  const out = text
    .replace(
      /(<<-?[ \t]*(\\?['"]?)([A-Za-z_]\w*)\2?[^\n]*\n)([\s\S]*?)(\n[ \t]*\3(?=\r?\n|$|\)))/g,
      (_, open: string, quote: string, _name, body: string, close: string) =>
        `${open}${lift(body, quote === '')}${close}`
    )
    .replace(
      /(@(['"])[ \t]*\r?\n)([\s\S]*?)(\r?\n\2@)/g,
      (_, open: string, quote: string, body: string, close: string) =>
        `${open}${lift(body, quote === '"')}${close}`
    )
  return { text: out, bodies }
}

export const dropBodies = (
  text: string,
  bodies: readonly { body: string; expands: boolean }[],
  expand: (body: string) => string
): string =>
  text.replace(BODY, (all, index: string) => {
    const found = bodies[Number(index)]
    return found ? (found.expands ? expand(found.body) : found.body) : all
  })

/** Whether this place in the text lies inside single quotes, which a shell passes on as written. */
function singleQuoted(text: string, at: number): boolean {
  let quote: string | null = null
  for (let i = 0; i < at; i += 1) {
    const ch = text[i]!
    if (quote) {
      quote = ch === quote ? null : quote
    } else if (ch === '"' || ch === "'") {
      quote = ch
    }
  }
  return quote === "'"
}

const slashes = (path: string): string => path.replaceAll('\\', '/').replace(/\/+$/, '')

/** A variable the text gives a value of its own is left to the ordinary reading. */
const reassigned = (text: string, name: string, powershell: boolean): boolean =>
  new RegExp(
    powershell
      ? `\\$\\{?env:${name}\\}?\\s*\\+?=(?!=)`
      : `(?<![\\w$\\{])${name}=|\\b(?:unset|read|for)\\s+(?:-\\w+\\s+)*${name}\\b`,
    powershell ? 'i' : ''
  ).test(text)

/** `$TEMP`, `$env:TMP`, `%TEMP%`, `GetTempPath()`, `mktemp` and `New-TemporaryFile` become
 *  variables whose values are known. What mktemp and its like make is new, so the job's own. */
export function tempVariables(
  text: string,
  dirs: TempDirs | undefined,
  powershell: boolean,
  seeds: Seeds,
  fresh: string[]
): string {
  const values = {
    TEMP: dirs?.temp,
    TMP: dirs?.tmp,
    TMPDIR: dirs?.tmpdir
  }
  const use = (name: string, value: string, after: string): string => {
    seeds.set(name, [slashes(value)])
    return /^\w/.test(after) ? `\${${name}}` : `$${name}`
  }
  // `trap 'rm -f "$f"' EXIT` runs that line later, so it is read as a line of its own.
  let out = powershell ? text : openTraps(text)
  for (const [name, value] of Object.entries(values)) {
    if (!value) {
      continue
    }
    const key = `__orca${name.toLowerCase()}`
    const put = (pattern: RegExp): void => {
      // None of these patterns captures, so the match, its place and the whole text follow.
      out = out.replace(pattern, (all: string, at: number, whole: string) =>
        singleQuoted(whole, at) ? all : use(key, value, whole.slice(at + all.length))
      )
    }
    put(new RegExp(`%${name}%`, 'gi'))
    if (powershell) {
      // PowerShell has no TMPDIR of its own on Windows, so only these two.
      if (name !== 'TMPDIR' && !reassigned(out, name, true)) {
        put(new RegExp(`\\$env:${name}\\b|\\$\\{env:${name}\\}`, 'gi'))
      }
    } else if (!reassigned(out, name, false)) {
      put(new RegExp(`\\$\\{${name}(?::?[-?=][^{}]*)?\\}|\\$${name}(?!\\w)`, 'g'))
      put(new RegExp(`\\$env:${name}\\b`, 'g'))
    }
  }
  const temp = values.TEMP ?? values.TMP
  if (!temp) {
    return out
  }
  if (powershell) {
    out = out.replace(
      /\$?\(\s*\[(?:System\.)?IO\.Path\]::GetTempPath\(\)\s*\)|\[(?:System\.)?IO\.Path\]::GetTempPath\(\)/gi,
      (all, at: number, whole: string) => use('__orcatemp', temp, whole.slice(at + all.length))
    )
  }
  const made = (): string => {
    const name = `__orcamade${fresh.length}`
    const path = `${slashes(temp)}/${name}__`
    fresh.push(path)
    seeds.set(name, [path])
    return `$${name}`
  }
  return powershell
    ? out.replace(
        /\(\s*New-TemporaryFile\s*\)(\.FullName)?|\bNew-TemporaryFile\b|\[(?:System\.)?IO\.Path\]::GetTempFileName\(\)/gi,
        made
      )
    : out.replace(/\$\(\s*mktemp\b[^()`]*\)|`\s*mktemp\b[^`]*`/g, made)
}

const NEW_EACH_TIME =
  /\$\$(?!\()|\$\{?RANDOM\}?|\$PID\b|\$\(\s*Get-Random[^()]*\)|\$\(\s*uuidgen\s*\)|\$\(\s*date\s+\+%s(?:%N)?\s*\)|\$?\(\s*\[(?:System\.)?guid\]::NewGuid\(\)(?:\.ToString\([^()]*\))?\s*\)|\[(?:System\.)?guid\]::NewGuid\(\)(?:\.Guid\b|\.ToString\([^()]*\))?/gi

const PART = String.raw`(?:'[^'\n]*'|"[^"\n]*"|\$\{?\w+\}?|\(\s*\[(?:System\.)?guid\]::NewGuid\(\)[^()]*(?:\(\))?\s*\)|[\w.\\/-]+)`
const bare = (part: string): string => part.replace(/^(['"])([\s\S]*)\1$/, '$2')

/** `Join-Path $a 'b'` and `[IO.Path]::Combine($a, 'b')` become one string. */
function joinedPaths(text: string): string {
  const one = (_: string, a: string, b: string): string =>
    `"${bare(a).replace(/[\\/]$/, '')}/${bare(b)}"`
  return text
    .replace(
      new RegExp(
        `\\(\\s*Join-Path\\s+(?:-Path\\s+)?(${PART})\\s+(?:-ChildPath\\s+)?(${PART})\\s*\\)`,
        'gi'
      ),
      one
    )
    .replace(
      new RegExp(
        `\\bJoin-Path\\s+(?:-Path\\s+)?(${PART})\\s+(?:-ChildPath\\s+)?(${PART})(?=\\s*(?:$|[;\\n|)}]))`,
        'gim'
      ),
      one
    )
    .replace(
      new RegExp(
        `\\[(?:System\\.)?IO\\.Path\\]::Combine\\(\\s*(${PART})\\s*,\\s*(${PART})\\s*\\)`,
        'gi'
      ),
      one
    )
}

function openTraps(text: string): string {
  return text.replace(
    /\btrap[ \t]+(?:--[ \t]+)?(?:'([^']*)'|"((?:[^"\\]|\\.)*)")((?:[ \t]+(?:EXIT|INT|TERM|HUP|ERR|RETURN|QUIT|\d+))+)/g,
    (_, single?: string, double?: string) => `\n${single ?? double?.replace(/\\(["$])/g, '$1')}\n`
  )
}

/** The shapes to take apart before the plain values are put in. */
export function tempShapes(text: string, powershell: boolean): string {
  let out = text
  if (powershell) {
    out = joinedPaths(out)
      // `$d = New-Item -ItemType Directory <path>`: the name holds that path.
      .replace(
        /\$(\w+)\s*=\s*(New-Item|ni|mkdir)\b([^\n;|]*?)(?<=\s)("[^"\n]*"|'[^'\n]*'|\$[\w{}]+(?:[\\/][^\s;|]*)?)([^\n;|]*)(\s*\|\s*Out-Null)?/gi,
        (_, name: string, verb: string, before: string, path: string, after: string) =>
          `$${name} = ${path}\n${verb}${before}${path}${after}`
      )
      .replace(/\$(\w+)\.FullName\b/gi, '$$$1')
  }
  // A new name is only marked where it is part of a path.
  return out.replace(NEW_EACH_TIME, (all, at: number, whole: string) =>
    /[\\/][^\s"';|&]*$|\bJoin-Path\b[^\n;]*$/.test(whole.slice(0, at)) ? NEW_PART : all
  )
}

type Put = (body: string, values: Seeds) => string

const ITEM = /'([^'\n]*)'|"([^"\n]*)"|([^\s'",]+)/g

/** The items of a loop's list, a wildcard read as "some file in there"; null when not all known. */
function listed(list: string): string[] | null {
  const items: string[] = []
  // `"$d"/*.txt` is one item.
  const joined = list.trim().replace(/(['"])([^'"\n]*)\1(?=[\\/*])/g, '$2')
  const whole = /^[^'"]*[\\/][^'"]*\*[^'"]*$/.test(joined)
  for (const match of whole ? [[joined, undefined, undefined, joined]] : joined.matchAll(ITEM)) {
    const item = match[1] ?? match[2] ?? match[3] ?? ''
    if (/[$`]/.test(item)) {
      return null
    }
    items.push(item.replace(/[^\\/]*[*?[{][\s\S]*$/, SOME_ITEM))
  }
  return items.length > 0 && items.length <= 24 ? items : null
}

const PATHISH = String.raw`(?:'[^'\n]*'|"[^"$\x60\n]*"|[^\s'"|;&$()]+)`
const LISTING = String.raw`\b(?:Get-ChildItem|gci|ls|dir)\b(?:[ \t]+-(?:LiteralPath|Path))?[ \t]+(${PATHISH})(?:[ \t]+-(?:Filter|Include|Exclude)[ \t]+[^\s|)]+|[ \t]+-(?:File|Directory|Recurse|Force|Name))*`

/** `for f in a b`, `foreach ($f in ...)`, `... | % { }` and `find d | xargs rm` become the plain
 *  commands they run, so each file they delete is seen. */
export function openLoops(text: string, powershell: boolean, put: Put): string {
  const each = (name: string, items: string[], body: string): string =>
    items.map((item) => put(body, new Map([[name.toLowerCase(), [item]]]))).join('\n')
  const some = (path: string): string => `'${bare(path).replace(/[\\/]$/, '')}/${SOME_ITEM}'`
  let out = text
  for (let round = 0; round < 4; round += 1) {
    const before = out
    out = powershell
      ? out
          .replace(
            new RegExp(
              `\\bforeach\\s*\\(\\s*\\$(\\w+)\\s+in\\s+\\(?\\s*${LISTING}\\s*\\)?\\s*\\)\\s*\\{([^{}]*)\\}`,
              'gi'
            ),
            (_, name: string, path: string, body: string) =>
              `\n${put(body, new Map([[name.toLowerCase(), [bare(some(path))]]]))}\n`
          )
          .replace(
            /\bforeach\s*\(\s*\$(\w+)\s+in\s+@?\(?([^(){}]*?)\)?\s*\)\s*\{([^{}]*)\}/gi,
            (all, name: string, list: string, body: string) => {
              const items = listed(list)
              return items ? `\n${each(name, items, body)}\n` : all
            }
          )
          .replace(
            new RegExp(
              `${LISTING}[ \\t]*\\|[ \\t]*(?:ForEach-Object|%)[ \\t]*\\{([^{}]*)\\}`,
              'gi'
            ),
            (_, path: string, body: string) =>
              `\n${put(body, new Map([['_', [bare(some(path))]]]))}\n`
          )
          .replace(
            new RegExp(`${LISTING}[ \\t]*\\|[ \\t]*(?:Remove-Item|rm|del|ri)\\b`, 'gi'),
            (_, path: string) => `Remove-Item ${some(path)}`
          )
          .replace(
            /((?:'[^'\n]*'|"[^"$\n]*")(?:[ \t]*[, ][ \t]*(?:'[^'\n]*'|"[^"$\n]*"))*)[ \t]*\|[ \t]*(?:ForEach-Object|%)[ \t]*\{([^{}]*)\}/gi,
            (all, list: string, body: string) => {
              const items = listed(list)
              return items ? `\n${each('_', items, body)}\n` : all
            }
          )
      : out
          .replace(
            /\bfor[ \t]+(\w+)[ \t]+in[ \t]+([^;\n]*?)[ \t]*(?:;|\n)\s*do\b((?:(?!\bfor\b)[\s\S])*?)\bdone\b/g,
            (all, name: string, list: string, body: string) => {
              const items = listed(list)
              return items ? `\n${each(name, items, body)}\n` : all
            }
          )
          .replace(
            new RegExp(
              `\\bfind[ \\t]+(${PATHISH})[^|\\n;]*\\|[ \\t]*xargs(?:[ \\t]+-[\\w0]+)*[ \\t]+(rm(?:[ \\t]+-\\w+)*)`,
              'g'
            ),
            (_, path: string, remove: string) => `${remove} ${some(path)}`
          )
    if (out === before) {
      break
    }
  }
  return out
}
