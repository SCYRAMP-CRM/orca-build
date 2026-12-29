// Reads and writes .env text: names and values only. Shared by the page (to preview a paste) and the server (which
// reads the text again itself and trusts nothing the page worked out). It never throws and never keeps a line's text in
// a message: a complaint names the line number only, because the line may be a value.

export type EnvEntry = { name: string; value: string }

export type EnvParseResult = {
  entries: EnvEntry[]
  /** Line numbers (1-based) that were not a NAME=value line, a comment or blank. */
  badLines: number[]
  /** Names that appeared more than once; the last value wins. */
  repeated: string[]
}

export const ENV_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_.-]*$/
export const MAX_ENV_NAME = 200
export const MAX_ENV_VALUE = 8000
export const MAX_ENV_ENTRIES = 500
export const MAX_ENV_TEXT = 256_000

const NAME_START = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=/

function unescapeDouble(raw: string): string {
  return raw.replace(/\\(["\\nrt$])/g, (_all, c: string) =>
    c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c
  )
}

/**
 * dotenv-style: `NAME=value`, `export NAME=value`, comments (`#` at the start of a line, or after whitespace behind an unquoted
 * value), single quotes (taken as they are), double quotes (escapes `\n \" \\`), and a quoted value that runs over several lines.
 */
export function parseEnvText(input: string): EnvParseResult {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const lines = text.split('\n')
  const found = new Map<string, string>()
  const repeated = new Set<string>()
  const badLines: number[] = []
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (line.trim() === '' || line.trimStart().startsWith('#')) {
      continue
    }
    const head = NAME_START.exec(line)
    if (!head) {
      badLines.push(index + 1)
      continue
    }
    const name = head[1]
    let rest = line.slice(head[0].length).replace(/^[ \t]+/, '')
    let value: string
    const quote = rest[0]
    if (quote === '"' || quote === "'") {
      let body = rest.slice(1)
      let closed = -1
      let startLine = index
      for (;;) {
        closed = quote === "'" ? body.indexOf("'") : indexOfClosingDouble(body)
        if (closed >= 0) {
          break
        }
        index += 1
        if (index >= lines.length) {
          break
        }
        body += `\n${lines[index]}`
      }
      if (closed < 0) {
        badLines.push(startLine + 1)
        index = startLine
        continue
      }
      const after = body.slice(closed + 1).trim()
      if (after !== '' && !after.startsWith('#')) {
        badLines.push(startLine + 1)
        continue
      }
      const inner = body.slice(0, closed)
      value = quote === "'" ? inner : unescapeDouble(inner)
    } else {
      const hash = rest.search(/\s#/)
      rest = hash >= 0 ? rest.slice(0, hash) : rest
      value = rest.trim()
    }
    if (found.has(name)) {
      repeated.add(name)
    }
    found.set(name, value)
  }
  return {
    entries: [...found].map(([name, value]) => ({ name, value })),
    badLines,
    repeated: [...repeated]
  }
}

function indexOfClosingDouble(body: string): number {
  for (let i = 0; i < body.length; i += 1) {
    if (body[i] === '\\') {
      i += 1
    } else if (body[i] === '"') {
      return i
    }
  }
  return -1
}

/** Why an entry cannot be stored, or null. Text only; never the value. */
export function envEntryProblem(entry: EnvEntry): string | null {
  if (!ENV_NAME_PATTERN.test(entry.name) || entry.name.length > MAX_ENV_NAME) {
    return 'A name must start with a letter or underscore and use only letters, digits, underscore, dot or dash.'
  }
  if (entry.value.length > MAX_ENV_VALUE) {
    return `A value can be at most ${MAX_ENV_VALUE} characters.`
  }
  return null
}

function needsQuotes(value: string): boolean {
  return value === '' ? false : /[\s#"'\\$`]/.test(value) || value !== value.trim()
}

/** .env text for a download: a value is quoted only when it has to be, and reads back to the same value. */
export function formatEnvText(entries: readonly EnvEntry[]): string {
  const lines = entries.map(({ name, value }) => {
    if (!needsQuotes(value)) {
      return `${name}=${value}`
    }
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t')
    return `${name}="${escaped}"`
  })
  return lines.length === 0 ? '' : `${lines.join('\n')}\n`
}
