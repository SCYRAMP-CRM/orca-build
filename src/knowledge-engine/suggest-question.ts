import type { Caller, Core } from './core.ts'
import { addFact, endFact, type SourceInput } from './facts.ts'
import { badRequest } from './fault.ts'
import type { Row } from './store.ts'

/** The two sentences of a question the worker asked: [0] is what the tree says, [1] what a source says now. */
type Says = { fact?: string; text: string; source?: SourceInput; private?: boolean }[]

const saysOf = (payload: Row): Says => (Array.isArray(payload.says) ? payload.says : [])

/** Which sentence the owner picked: 0 the tree's, 1 the new one. Checked before anything is written. */
export function choice(payload: Row, choose: unknown): 0 | 1 {
  const says = saysOf(payload)
  if ((choose !== 0 && choose !== 1) || says.length !== 2 || !payload.node) {
    throw badRequest(
      'Choose which of the two sentences is right: 0 for the tree, 1 for the new one.'
    )
  }
  return choose
}

/**
 * The owner said the new sentence is right: it becomes a fact of the same node with its own source, and the
 * old fact ends, pointing at it. What a chat said is written private, whatever the payload says.
 */
export function carryOutQuestion(
  core: Core,
  caller: Caller,
  payload: Row,
  sure: number,
  n: number,
  at: number
): void {
  const [was, now] = saysOf(payload)
  const node = core.node(caller, payload.node).id
  const old =
    (was!.fact ? core.store.get('select * from fact where uid=?', String(was!.fact)) : null) ??
    core.store.get(
      'select * from fact where node=? and text=? and until_n is null',
      node,
      was!.text
    )
  const made = addFact(
    core,
    caller,
    node,
    {
      text: now!.text,
      source: now!.source,
      sure,
      private: now!.private === true || now!.source?.kind === 'chat'
    },
    n,
    at
  )
  if (old && old.until_n === null) {
    endFact(core, old, n, at, made)
  }
}
