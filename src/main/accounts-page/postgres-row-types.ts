// Turns the text a Postgres server sends for a row into values: numbers, booleans, dates, JSON, arrays. Only the types the
// Accounts tables use are converted; anything else stays text (a safe default).
export type PgColumn = { name: string; type: number }

export function parseDescription(body: Buffer): PgColumn[] {
  const count = body.readInt16BE(0)
  const columns: PgColumn[] = []
  let at = 2
  for (let i = 0; i < count; i += 1) {
    const end = body.indexOf(0, at)
    const name = body.subarray(at, end).toString('utf8')
    at = end + 1
    // table oid (4), column number (2), type oid (4), size (2), modifier (4), format (2)
    const type = body.readInt32BE(at + 6)
    columns.push({ name, type })
    at += 18
  }
  return columns
}

/** The elements of a one-dimensional text array such as {a,"b c",NULL}. */
export function parseArray(text: string): (string | null)[] {
  if (text === '{}' || text === '') {
    return []
  }
  const out: (string | null)[] = []
  let i = 1
  while (i < text.length - 1) {
    if (text[i] === '"') {
      let value = ''
      i += 1
      while (text[i] !== '"') {
        if (text[i] === '\\') {
          i += 1
        }
        value += text[i]
        i += 1
      }
      i += 1
      out.push(value)
    } else {
      let end = text.indexOf(',', i)
      if (end < 0 || end > text.length - 1) {
        end = text.length - 1
      }
      const raw = text.slice(i, end)
      out.push(raw === 'NULL' ? null : raw)
      i = end
    }
    i += 1 // the comma
  }
  return out
}

const ARRAYS: Record<number, (item: string) => unknown> = {
  1009: (v) => v, // text[]
  1015: (v) => v, // varchar[]
  2951: (v) => v, // uuid[]
  1007: Number, // int4[]
  1000: (v) => v === 't' // bool[]
}

function convert(type: number, text: string): unknown {
  switch (type) {
    case 16:
      return text === 't'
    case 21:
    case 23:
    case 26:
    case 700:
    case 701:
      return Number(text)
    case 20: {
      const n = Number(text)
      return Number.isSafeInteger(n) ? n : text
    }
    case 114:
    case 3802:
      return JSON.parse(text)
    case 1082:
    case 1114:
    case 1184:
      return new Date(
        text.length === 10
          ? `${text}T00:00:00Z`
          : text.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')
      )
    case 17:
      return Buffer.from(text.slice(2), 'hex')
    default: {
      const element = ARRAYS[type]
      return element ? parseArray(text).map((item) => (item === null ? null : element(item))) : text
    }
  }
}

export function parseRow(columns: PgColumn[], body: Buffer): Record<string, unknown> {
  const count = body.readInt16BE(0)
  const row: Record<string, unknown> = {}
  let at = 2
  for (let i = 0; i < count; i += 1) {
    const length = body.readInt32BE(at)
    at += 4
    if (length < 0) {
      row[columns[i].name] = null
    } else {
      row[columns[i].name] = convert(
        columns[i].type,
        body.subarray(at, at + length).toString('utf8')
      )
      at += length
    }
  }
  return row
}
