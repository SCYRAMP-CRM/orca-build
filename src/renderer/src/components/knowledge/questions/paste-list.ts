export type PastedAnswer = { q: string; text: string }

const MOST = 500
const HEADS = /^(q|ques|question|questions|sawaal|frage)$/i
const Q_MARK = /^\s*(?:\d+[.)]\s*)?(?:q|question)\s*\d*\s*[:.)-]\s*/i
const A_MARK = /^\s*(?:a|ans|answer)\s*\d*\s*[:.)-]\s*/i
const LIST_MARK = /^\s*(?:\d+[.)]|[-*•])\s+/

const tidy = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Cells of a pasted table: with quotes, a cell may hold the separator, a quote or a line break. */
function table(text: string, separator: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') {
        cell += c
      } else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else {
        quoted = false
      }
    } else if (c === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (c === separator || c === '\n') {
      row.push(tidy(cell))
      cell = ''
      if (c === '\n') {
        rows.push(row)
        row = []
      }
    } else {
      cell += c
    }
  }
  rows.push([...row, tidy(cell)])
  return rows.filter((one) => one.some((part) => part !== ''))
}

const pair = (cells: string[], between: string): PastedAnswer => ({
  q: cells[0] ?? '',
  text: cells.slice(1).filter(Boolean).join(between)
})

/** Lines with "Q:" and "A:"; an answer may go over several lines. */
function marked(lines: string[]): PastedAnswer[] {
  const out: PastedAnswer[] = []
  let into: 'q' | 'text' = 'q'
  for (const line of lines) {
    if (Q_MARK.test(line)) {
      out.push({ q: line.replace(Q_MARK, ''), text: '' })
      into = 'q'
    } else if (out.length > 0) {
      const last = out.at(-1)!
      if (A_MARK.test(line)) {
        into = 'text'
      }
      last[into] += ` ${line.replace(A_MARK, '')}`
    }
  }
  return out
}

/** "Question? Answer" on one line, or the answer on the lines below its question. */
function plain(lines: string[]): PastedAnswer[] {
  const out: PastedAnswer[] = []
  for (const raw of lines) {
    const line = raw.replace(LIST_MARK, '')
    const end = line.search(/\?(?=\s|$)/)
    const cut = end < 0 ? /^(.{3,}?)\s*(?:\||=|:|\s[-–—]\s|,)\s*(.+)$/.exec(line) : null
    if (end >= 0) {
      out.push({
        q: line.slice(0, end + 1),
        text: line.slice(end + 1).replace(/^\s*[-–—:,|=]\s*/, '')
      })
    } else if (out.at(-1)?.q.endsWith('?') && !(LIST_MARK.test(raw) && out.at(-1)!.text)) {
      out.at(-1)!.text += ` ${line}`
    } else {
      out.push(cut ? { q: cut[1]!, text: cut[2]! } : { q: line, text: '' })
    }
  }
  return out
}

/** Questions with their answers out of a pasted table, a spreadsheet, or plain lines. One without an answer stays open. */
export function readPastedList(pasted: string): PastedAnswer[] {
  const text = pasted.replace(/\r\n?/g, '\n')
  const lines = text.split('\n').filter((line) => line.trim() !== '')
  if (lines.length === 0) {
    return []
  }
  const quoted = lines.filter((line) => /^\s*"/.test(line)).length
  const found = text.includes('\t')
    ? table(text, '\t').map((cells) => pair(cells, ' '))
    : lines.some((line) => Q_MARK.test(line)) && lines.some((line) => A_MARK.test(line))
      ? marked(lines)
      : quoted > 0 && quoted >= lines.length / 2
        ? table(text, ',').map((cells) => pair(cells, ', '))
        : plain(lines)
  const rows = found
    .map((one) => ({ q: tidy(one.q), text: tidy(one.text) }))
    .filter((one) => one.q !== '')
  return (HEADS.test(rows[0]?.q ?? '') ? rows.slice(1) : rows).slice(0, MOST)
}

const plainKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Which rows ask what an earlier row asked already. */
export function repeated(rows: readonly PastedAnswer[]): boolean[] {
  const seen = new Set<string>()
  return rows.map(({ q }) => {
    const key = plainKey(q)
    return seen.has(key) || !seen.add(key)
  })
}
