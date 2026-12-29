import type { Store } from './store.ts'

export const DIMENSIONS = 384
const WORDS = DIMENSIONS / 32
/** How many of the closest by sign are then compared exactly. */
const CLOSEST_FIRST = 400

/** Meaning search in plain arrays: compare 384 signs first, then the best few hundred exactly. */
export class VectorIndex {
  private values = new Int8Array(1024 * DIMENSIONS)
  private signs = new Uint32Array(1024 * WORDS)
  private lengths = new Float32Array(1024)
  private docs = new Int32Array(1024)
  private readonly slots = new Map<number, number>()
  private used = 0

  load(store: Store, model: string): void {
    for (const row of store.all('select doc, v from vector where model = ?', model)) {
      this.set(row.doc, new Int8Array(row.v.buffer, row.v.byteOffset, DIMENSIONS))
    }
  }

  get size(): number {
    return this.slots.size
  }

  has(doc: number): boolean {
    return this.slots.has(doc)
  }

  set(doc: number, vector: Int8Array): void {
    let slot = this.slots.get(doc)
    if (slot === undefined) {
      slot = this.used++
      if (slot >= this.docs.length) {
        this.grow()
      }
      this.slots.set(doc, slot)
      this.docs[slot] = doc
    }
    this.values.set(vector, slot * DIMENSIONS)
    this.signs.set(signsOf(vector), slot * WORDS)
    let sum = 0
    for (const value of vector) {
      sum += value * value
    }
    this.lengths[slot] = Math.sqrt(sum) || 1
  }

  /** The last entry takes the free slot, so the arrays stay dense. */
  delete(doc: number): void {
    const slot = this.slots.get(doc)
    if (slot === undefined) {
      return
    }
    const last = --this.used
    this.slots.delete(doc)
    if (slot !== last) {
      this.values.copyWithin(slot * DIMENSIONS, last * DIMENSIONS, (last + 1) * DIMENSIONS)
      this.signs.copyWithin(slot * WORDS, last * WORDS, (last + 1) * WORDS)
      this.lengths[slot] = this.lengths[last]!
      this.docs[slot] = this.docs[last]!
      this.slots.set(this.docs[slot]!, slot)
    }
  }

  private grow(): void {
    const size = this.docs.length * 2
    const values = new Int8Array(size * DIMENSIONS)
    values.set(this.values)
    this.values = values
    const signs = new Uint32Array(size * WORDS)
    signs.set(this.signs)
    this.signs = signs
    const lengths = new Float32Array(size)
    lengths.set(this.lengths)
    this.lengths = lengths
    const docs = new Int32Array(size)
    docs.set(this.docs)
    this.docs = docs
  }

  nearest(query: Int8Array, count: number, allowed?: (doc: number) => boolean): Near[] {
    const sign = signsOf(query)
    const away = new Uint16Array(this.used)
    const tally = new Uint32Array(DIMENSIONS + 1)
    for (let i = 0, at = 0; i < this.used; i++, at += WORDS) {
      let bits = 0
      for (let w = 0; w < WORDS; w++) {
        bits += ones(this.signs[at + w]! ^ sign[w]!)
      }
      if (allowed && !allowed(this.docs[i]!)) {
        bits = DIMENSIONS + 1
      } else {
        tally[bits]!++
      }
      away[i] = bits
    }
    let cut = 0
    let taken = tally[0]!
    while (taken < Math.max(count, CLOSEST_FIRST) && cut < DIMENSIONS) {
      taken += tally[++cut]!
    }
    let length = 0
    for (const value of query) {
      length += value * value
    }
    const near: Near[] = []
    for (let i = 0; i < this.used; i++) {
      if (away[i]! <= cut) {
        let sum = 0
        for (let j = 0, at = i * DIMENSIONS; j < DIMENSIONS; j++) {
          sum += query[j]! * this.values[at + j]!
        }
        near.push({
          doc: this.docs[i]!,
          close: sum / ((this.lengths[i]! || 1) * (Math.sqrt(length) || 1))
        })
      }
    }
    return near.sort((a, b) => b.close - a.close).slice(0, count)
  }
}

export type Near = { doc: number; close: number }

function signsOf(vector: Int8Array): Uint32Array {
  const out = new Uint32Array(WORDS)
  for (let j = 0; j < DIMENSIONS; j++) {
    if (vector[j]! > 0) {
      out[j >> 5]! |= 1 << (j & 31)
    }
  }
  return out
}

function ones(value: number): number {
  let x = value - ((value >>> 1) & 0x55555555)
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333)
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24
}

export function toSmall(vector: ArrayLike<number>): Int8Array {
  const out = new Int8Array(DIMENSIONS)
  for (let j = 0; j < DIMENSIONS; j++) {
    out[j] = Math.max(-127, Math.min(127, Math.round(vector[j]! * 400)))
  }
  return out
}
