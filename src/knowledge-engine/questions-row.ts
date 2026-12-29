import type { KnowledgeQuestion } from '../shared/knowledge/knowledge-types.ts'
import { ref } from './cards.ts'
import { reader, type Caller, type Core } from './core.ts'
import { MODEL_NAME } from './embed.ts'
import { toFact } from './facts.ts'
import { badRequest, forbidden } from './fault.ts'
import { OWNER } from './memory.ts'
import { withoutQuestion } from './speak.ts'
import { iso, newUid, type Row } from './store.ts'
import { nameKey } from './words.ts'

export type Vector = Int8Array | null
export const ASKED_IN = new Set(['call', 'chat', 'typed'])

export function ownerOnly(caller: Caller): void {
  if (reader(caller) !== OWNER) {
    throw forbidden()
  }
}

/** An answer that was ended without a new one leaves its question open again. */
export function answerOf(core: Core, row: Row): Row | null {
  let fact = row.fact === null ? null : core.store.get('select * from fact where id=?', row.fact)
  for (let step = 0; fact && fact.until_n !== null && step < 100; step++) {
    fact = fact.replaced_by
      ? core.store.get('select * from fact where id=?', fact.replaced_by)
      : null
  }
  return fact && core.memory.nodes.get(fact.node)?.state === 'live' ? fact : null
}

export function shown(core: Core, row: Row): KnowledgeQuestion {
  const fact = answerOf(core, row)
  return {
    id: row.uid,
    text: row.text,
    wordings: JSON.parse(row.wordings),
    state: fact ? 'answered' : 'open',
    times: row.times,
    firstAt: iso(row.first_at),
    lastAt: iso(row.last_at),
    askedIn: row.asked_in,
    node: fact ? ref(core, fact.node) : null,
    answer: fact ? withoutQuestion(fact.text) : null,
    fact: fact ? toFact(core, fact) : null
  }
}

export function asked(value: unknown): 'call' | 'chat' | 'typed' {
  const from = value ?? 'typed'
  if (!ASKED_IN.has(String(from))) {
    throw badRequest('A question comes from a call, a chat or is typed.')
  }
  return from as 'typed'
}

export function insert(
  core: Core,
  q: string,
  from: string,
  times: number,
  vector: Vector,
  at: number
): Row {
  const id = core.store.run(
    `insert into question(uid, key, text, wordings, state, times, first_at, last_at, asked_in, model, v)
     values (?,?,?,?,'open',?,?,?,?,?,?)`,
    newUid('q'),
    nameKey(q),
    q,
    JSON.stringify([q]),
    times,
    at,
    at,
    from,
    vector ? MODEL_NAME : null,
    vector ? new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength) : null
  )
  return core.store.get('select * from question where id=?', id)!
}
