// A small reader for shell command lines (bash, cmd and PowerShell alike), enough for the hold:
// it splits a call into the commands it runs, outside quotes, and finds what hides inside `$(...)`,
// backticks and here-documents. It does not run or expand anything.

export type Word = {
  /** The word with its quotes taken off. */
  text: string
  /** It holds something not known until it runs: `$X`, `$(...)`, `%X%`, a backtick. */
  dynamic: boolean
  quoted: boolean
}

export type Redirect = { op: string; target: Word }

export type Segment = {
  words: Word[]
  redirects: Redirect[]
  /** Followed by `&`: started in the background. */
  background: boolean
  /** The command before it was piped into this one (`a | b`): its input is not in the line. */
  afterPipe: boolean
  /** The body of a here-document given to this command. */
  heredoc: string | null
  /** Text inside `$(...)` and backticks of this command, to be read as commands too. */
  nested: string[]
  /** The command line this segment was cut from, for the words of a hold. */
  source: string
}

const SEPARATORS = new Set([';', '\n'])

function matchClose(text: string, open: number, openCh: string, closeCh: string): number {
  let depth = 0
  let quote: string | null = null
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i]!
    if (quote) {
      if (ch === quote) {
        quote = null
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch
    } else if (ch === openCh) {
      depth += 1
    } else if (ch === closeCh) {
      depth -= 1
      if (depth === 0) {
        return i
      }
    }
  }
  return -1
}

type Builder = { text: string; dynamic: boolean; quoted: boolean; started: boolean }
const fresh = (): Builder => ({ text: '', dynamic: false, quoted: false, started: false })

/** Cuts a command line into segments. Never throws. */
export function parseShell(input: string): Segment[] {
  const segments: Segment[] = []
  let words: Word[] = []
  let redirects: Redirect[] = []
  let nested: string[] = []
  let heredoc: string | null = null
  // A holder, so the closure's writes are seen by the loop below.
  const heredocWait: { delimiter: string | null } = { delimiter: null }
  let redirectOp: string | null = null
  let word = fresh()
  let segmentStart = 0
  let pipeNext = false
  const pushWord = (): void => {
    if (!word.started) {
      return
    }
    const done: Word = { text: word.text, dynamic: word.dynamic, quoted: word.quoted }
    word = fresh()
    if (redirectOp !== null) {
      redirects.push({ op: redirectOp, target: done })
      redirectOp = null
    } else if (
      heredocWait.delimiter === null &&
      words.at(-1)?.text === '<<' &&
      !words.at(-1)?.quoted
    ) {
      words.pop()
      heredocWait.delimiter = done.text.replace(/^-/, '')
    } else {
      words.push(done)
    }
  }
  const endSegment = (end: number, background: boolean): void => {
    pushWord()
    if (words.length > 0 || redirects.length > 0 || heredoc !== null) {
      segments.push({
        words,
        redirects,
        background,
        afterPipe: pipeNext,
        heredoc,
        nested,
        source: input.slice(segmentStart, end).trim()
      })
    }
    words = []
    redirects = []
    nested = []
    heredoc = null
    redirectOp = null
    segmentStart = end + 1
    pipeNext = false
  }
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!
    if (ch === '\\' && input[i + 1] === '\n') {
      i += 1
      continue
    }
    if (ch === "'") {
      const close = input.indexOf("'", i + 1)
      const end = close === -1 ? input.length : close
      word.text += input.slice(i + 1, end)
      word.started = true
      word.quoted = true
      i = end
      continue
    }
    if (ch === '"') {
      word.started = true
      word.quoted = true
      let j = i + 1
      while (j < input.length && input[j] !== '"') {
        if (input[j] === '\\' && (input[j + 1] === '"' || input[j + 1] === '\\')) {
          word.text += input[j + 1]
          j += 2
          continue
        }
        if (input[j] === '$' && input[j + 1] === '(') {
          const close = matchClose(input, j + 1, '(', ')')
          const end = close === -1 ? input.length : close
          nested.push(input.slice(j + 2, end))
          word.dynamic = true
          word.text += input.slice(j, end + 1)
          j = end + 1
          continue
        }
        if (input[j] === '`') {
          const close = input.indexOf('`', j + 1)
          if (close !== -1) {
            nested.push(input.slice(j + 1, close))
            word.dynamic = true
            word.text += input.slice(j, close + 1)
            j = close + 1
            continue
          }
        }
        if (input[j] === '$' && /[A-Za-z_{@*#?!]/.test(input[j + 1] ?? '')) {
          word.dynamic = true
        }
        word.text += input[j]
        j += 1
      }
      i = j
      continue
    }
    if (ch === '$' && input[i + 1] === '(') {
      const close = matchClose(input, i + 1, '(', ')')
      const end = close === -1 ? input.length : close
      nested.push(input.slice(i + 2, end))
      word.text += input.slice(i, end + 1)
      word.dynamic = true
      word.started = true
      i = end
      continue
    }
    if (ch === '`') {
      const close = input.indexOf('`', i + 1)
      if (close !== -1) {
        nested.push(input.slice(i + 1, close))
        word.text += input.slice(i, close + 1)
        word.dynamic = true
        word.started = true
        i = close
      }
      continue
    }
    if (ch === '$' && /[A-Za-z_{@*#?!]/.test(input[i + 1] ?? '')) {
      word.dynamic = true
    }
    if (ch === '%' && /^%[A-Za-z_][A-Za-z0-9_]*%/.test(input.slice(i))) {
      word.dynamic = true
    }
    if (ch === '#' && !word.started) {
      const eol = input.indexOf('\n', i)
      i = eol === -1 ? input.length : eol - 1
      continue
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      pushWord()
      continue
    }
    if (SEPARATORS.has(ch)) {
      endSegment(i, false)
      if (ch === '\n' && heredocWait.delimiter !== null) {
        const lines = input.slice(i + 1).split('\n')
        const body: string[] = []
        let used = 0
        for (const line of lines) {
          used += line.length + 1
          if (line.trim() === heredocWait.delimiter) {
            break
          }
          body.push(line)
        }
        const last = segments.at(-1)
        if (last) {
          last.heredoc = body.join('\n')
        }
        heredocWait.delimiter = null
        i += used
        segmentStart = i + 1
      }
      continue
    }
    if (ch === '&' && input[i + 1] === '&') {
      endSegment(i, false)
      i += 1
      segmentStart = i + 1
      continue
    }
    if (ch === '|') {
      const double = input[i + 1] === '|'
      endSegment(i, false)
      i += double || input[i + 1] === '&' ? 1 : 0
      segmentStart = i + 1
      pipeNext = !double
      continue
    }
    if (ch === '&') {
      if (!word.started && words.length === 0) {
        continue
      }
      endSegment(i, true)
      continue
    }
    if ((ch === '{' || ch === '}') && !word.started && /^\s|^$/.test(input.slice(i + 1, i + 2))) {
      endSegment(i, false)
      continue
    }
    if (ch === '(' || ch === ')') {
      if (!word.started) {
        endSegment(i, false)
        continue
      }
    }
    if (ch === '>' || ch === '<') {
      if (/^\d+$/.test(word.text) || word.text === '&') {
        word = fresh()
      } else {
        pushWord()
      }
      let op = ch
      while (input[i + 1] === ch || (ch === '>' && input[i + 1] === '|')) {
        i += 1
        op += input[i]
      }
      if (input[i + 1] === '&') {
        // `2>&1`: a copy of a stream, not a file.
        i += 1
        while (/[\d-]/.test(input[i + 1] ?? '')) {
          i += 1
        }
        continue
      }
      if (op === '<<') {
        words.push({ text: '<<', dynamic: false, quoted: false })
      } else if (op.startsWith('>')) {
        redirectOp = op
      } else {
        redirectOp = op
      }
      continue
    }
    word.text += ch
    word.started = true
  }
  endSegment(input.length, false)
  return segments
}

/** The command name of a segment, the way a person reads it: no quotes, no path, no extension. */
export function commandName(text: string): string {
  const base = text.replaceAll('\\', '/').split('/').pop() ?? text
  return base.toLowerCase().replace(/\.(exe|cmd|bat|com)$/, '')
}
