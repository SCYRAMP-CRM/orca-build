// The look-up behind "Let me check" (item 357 part 2): finds what a chat holds about some words, by BM25 over its messages and the
// results of its steps. The index lives in memory only, is built when the first question comes, and is kept up to date after that.
import type { AgentJournalRenderItem } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { redactVoiceText } from './chat-voice-redaction'
import { baseName, messageTextOf, stepWords } from './chat-voice-record-words'

export type FoundPiece = {
  who: 'owner' | 'you' | 'mail' | 'step'
  text: string
  at: number
  itemId: string
  /** The item was cut to a head by the server, so more of it exists than is searched. */
  cut: boolean
  /** How many of the asked words this item does not hold. */
  missing: number
}

const K1 = 1.2
const B = 0.75
const PIECE_CHARS = 600
const TOTAL_CHARS = 4000
const FIELD_CHARS = 4000
const FILLER = new Set(
  'the is are was were be been it its this that these those you your he she we they my me did do does say said how which who when where what and or of to in on at for with from about not any'.split(
    ' '
  )
)
const TOKEN = /\p{N}+(?:[.,]\p{N}+)*|[\p{L}\p{N}]+/gu

const isNumber = (term: string): boolean => /^\p{N}/u.test(term)
const stem = (word: string): string =>
  word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word

/** The words of a text that count: lower case, no filler, no one-letter word, a plural as its singular. */
export function termsOf(text: string): string[] {
  return (text.toLowerCase().match(TOKEN) ?? [])
    .filter((word) => !FILLER.has(word) && (word.length > 1 || isNumber(word)))
    .map(stem)
}

/** What of an item is searched: its words, its file, and what it printed. */
export function searchTextOf(item: AgentJournalRenderItem, cap = FIELD_CHARS): string {
  const { body } = item
  if (body.kind === 'message') {
    return body.role === 'user' || body.role === 'assistant' ? messageTextOf(item) : ''
  }
  const words = stepWords(item)
  if (body.kind === 'diff') {
    return `${words} ${body.patch.head.slice(0, cap)}`
  }
  if (body.kind !== 'tool-call') {
    return ''
  }
  const given =
    body.input && typeof body.input === 'object' ? (body.input as Record<string, unknown>) : {}
  // A file is searched and shown by its plain name, never by its folders.
  const fields = ['description', 'file_path', 'path', 'notebook_path', 'pattern', 'query', 'url']
    .map((name) =>
      typeof given[name] === 'string'
        ? name.endsWith('path')
          ? baseName(given[name])
          : given[name].slice(0, cap)
        : ''
    )
    .filter((field) => field && !words.includes(field))
  return `${words} ${fields.join(' ')} ${body.output?.head.slice(0, cap) ?? ''}`
}

const isCut = (item: AgentJournalRenderItem): boolean =>
  item.shortened === true ||
  (item.body.kind === 'tool-call' && item.body.output?.truncated === true) ||
  (item.body.kind === 'diff' && item.body.patch.truncated)

/** A piece of at most PIECE_CHARS around where the asked words are densest. */
function pieceOf(text: string, wanted: Set<string>): string {
  const hits: number[] = []
  for (const match of text.toLowerCase().matchAll(TOKEN)) {
    if (wanted.has(stem(match[0]))) {
      hits.push(match.index)
    }
  }
  let start = 0
  let best = -1
  for (const at of hits) {
    const count = hits.filter((other) => other >= at && other < at + PIECE_CHARS - 60).length
    if (count > best) {
      best = count
      start = at
    }
  }
  start = Math.max(0, start - 60)
  const space = text.lastIndexOf(' ', start)
  start = start > 0 && start - space < 60 ? space + 1 : start
  const end = Math.min(text.length, start + PIECE_CHARS)
  const cut = end < text.length ? text.lastIndexOf(' ', end) : end
  return `${start > 0 ? '…' : ''}${text.slice(start, cut > start ? cut : end).trim()}${end < text.length ? '…' : ''}`
}

type Doc = { terms: Map<string, number>; length: number }

export function createFinder(
  itemOf: (id: string) => AgentJournalRenderItem | undefined,
  whoOf: (item: AgentJournalRenderItem) => FoundPiece['who']
) {
  const docs = new Map<string, Doc>()
  const postings = new Map<string, Map<string, number>>()
  const texts = new Map<string, string>()
  let total = 0
  let built = false

  const drop = (id: string): void => {
    const doc = docs.get(id)
    if (!doc) {
      return
    }
    for (const term of doc.terms.keys()) {
      const rows = postings.get(term)
      rows?.delete(id)
      if (rows?.size === 0) {
        postings.delete(term)
      }
    }
    total -= doc.length
    docs.delete(id)
  }

  function index(item: AgentJournalRenderItem, text = searchTextOf(item)): void {
    drop(item.itemId)
    const words = termsOf(text)
    if (words.length === 0) {
      return
    }
    const terms = new Map<string, number>()
    for (const word of words) {
      terms.set(word, (terms.get(word) ?? 0) + 1)
    }
    for (const [term, count] of terms) {
      const rows = postings.get(term) ?? new Map<string, number>()
      rows.set(item.itemId, count)
      postings.set(term, rows)
    }
    docs.set(item.itemId, { terms, length: words.length })
    total += words.length
  }

  return {
    /** Keeps the index up to date once it exists; before the first question there is none to keep. */
    update: (item: AgentJournalRenderItem) => {
      texts.delete(item.itemId)
      if (built) {
        index(item)
      }
    },
    remove: (id: string) => {
      drop(id)
      texts.delete(id)
    },
    /** Whole text of an item the server had cut: searched in place of its head, shown nowhere else. */
    supply: (item: AgentJournalRenderItem, text: string) => {
      texts.set(item.itemId, text)
      if (built) {
        index(item, text)
      }
    },
    search(allItems: () => AgentJournalRenderItem[], words: string, limit = 5): FoundPiece[] {
      if (!built) {
        for (const item of allItems()) {
          index(item, texts.get(item.itemId))
        }
        built = true
      }
      const asked = [...new Set(termsOf(words))]
      const scores = new Map<string, number>()
      const average = total / Math.max(1, docs.size)
      for (const term of asked) {
        const rows = postings.get(term)
        if (!rows) {
          continue
        }
        const idf = Math.log(1 + (docs.size - rows.size + 0.5) / (rows.size + 0.5))
        for (const [id, count] of rows) {
          const length = docs.get(id)?.length ?? 1
          const part = (idf * count * (K1 + 1)) / (count + K1 * (1 - B + (B * length) / average))
          scores.set(id, (scores.get(id) ?? 0) + (isNumber(term) ? 2 : 1) * part)
        }
      }
      const order = (id: string): number => itemOf(id)?.sequence ?? 0
      const best = [...scores]
        .sort((a, b) => b[1] - a[1] || order(b[0]) - order(a[0]))
        .slice(0, limit)
      const wanted = new Set(asked)
      const found: FoundPiece[] = []
      let used = 0
      for (const [id] of best) {
        const item = itemOf(id)
        if (!item) {
          continue
        }
        const text = texts.get(id) ?? searchTextOf(item)
        const part = pieceOf(text, wanted)
        const piece = redactVoiceText(
          item.body.kind !== 'message' && part.startsWith('…')
            ? `${stepWords(item)}: ${part}`
            : part
        )
        if (used + piece.length > TOTAL_CHARS) {
          break
        }
        used += piece.length
        const doc = docs.get(id)
        found.push({
          who: whoOf(item),
          text: piece,
          at: item.observedAt,
          itemId: id,
          cut: isCut(item) && !texts.has(id),
          missing: asked.filter((term) => !doc?.terms.has(term)).length
        })
      }
      return found
    }
  }
}
