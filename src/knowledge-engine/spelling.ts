import type { Store } from './store.ts'
import { alike, isNumber, words } from './words.ts'

const letters = (word: string): number => {
  let mask = 0
  for (let i = 0; i < word.length; i++) {
    mask |= 1 << (word.charCodeAt(i) % 31)
  }
  return mask
}

function ones(value: number): number {
  let x = value - ((value >>> 1) & 0x55555555)
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

const MOST = 4

/** Every word used in a name, so a misspelt word is first turned into the words it may have meant. */
export class Spelling {
  private readonly known = new Map<string, number>()

  load(store: Store): void {
    for (const row of store.all("select title from doc where kind in ('node','file')")) {
      this.learn(row.title)
    }
  }

  /** Words stay known when a name goes; a word too many only costs one look that finds nothing. */
  learn(text: string): void {
    for (const word of words(text)) {
      if (word.length > 2 && !isNumber(word) && !this.known.has(word)) {
        this.known.set(word, letters(word))
      }
    }
  }

  has(word: string): boolean {
    return this.known.has(word)
  }

  near(word: string): string[] {
    if (word.length < 4 || isNumber(word)) {
      return []
    }
    const mask = letters(word)
    const out: string[] = []
    for (const [other, its] of this.known) {
      const gap = Math.abs(other.length - word.length)
      if (other !== word && gap <= 4 && ones(mask ^ its) <= 4 + gap && alike(word, other)) {
        out.push(other)
      }
    }
    return out.sort((a, b) => closeness(word, b) - closeness(word, a)).slice(0, MOST)
  }
}

/** Shared beginning and shared letters: enough to put the likelier words first. */
function closeness(a: string, b: string): number {
  let same = 0
  while (same < a.length && a[same] === b[same]) {
    same++
  }
  return same - Math.abs(a.length - b.length) - ones(letters(a) ^ letters(b))
}
