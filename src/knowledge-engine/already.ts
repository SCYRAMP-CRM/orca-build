import type { KnowledgeCheck } from '../shared/knowledge/knowledge-types.ts'
import { pathRefs, ref } from './cards.ts'
import type { Caller, Core } from './core.ts'
import { find, type Found } from './search.ts'
import { alike, content, isNumber, negatives, words } from './words.ts'

/** Below this closeness, with no word in common, a sentence is about something the tree does not have. */
const FAR = 0.84
/** A sentence counts as said when it has only words of the entry and at least half of the entry's. */
const COVER = 0.5
const NEAR_ENOUGH = 0.85

/** Names this near in meaning are shown to the person ("clients" and "customers"). */
const NEAR_NAME = 0.93

export type CheckParams = {
  structure?: string
  text: string
  parent?: string | null
  as?: 'name' | 'fact'
}
type Judged = { hit: Found; same: boolean; clash: boolean; shared: number }

/** A name is judged as a name: the same one may stand under two parents, but the person is asked. */
export function checkName(
  core: Core,
  caller: Caller,
  params: CheckParams,
  vector: Int8Array | null
): KnowledgeCheck {
  const text = core.text(params.text, 'text', 20_000)
  const view = core.view(caller, core.structure(caller, params.structure))
  const parent = params.parent ? core.node(caller, params.parent).id : 0
  const said = words(text)
  const near: { id: number; how: 'same' | 'near'; why: string }[] = []
  for (const hit of find(core, caller, text, { vector, limit: 12, kinds: ['node'] })) {
    const names = hit.title.split(' / ').map(words)
    if (names.some((name) => name.join(' ') === said.join(' '))) {
      near.push({ id: hit.node!, how: 'same', why: 'name' })
    } else if (names.some((name) => alikeName(said, name))) {
      near.push({ id: hit.node!, how: 'near', why: 'spelling' })
    } else if (hit.close >= NEAR_NAME) {
      near.push({ id: hit.node!, how: 'near', why: 'meaning' })
    }
  }
  const here = near.find(
    (one) => one.how === 'same' && (view.spots.get(one.id)?.parent ?? 0) === parent
  )
  const verdict = here ? 'same' : near.length > 0 ? 'unsure' : 'new'
  return {
    verdict,
    sure: here ? 0.99 : near.length > 0 ? 0.6 : 0.9,
    by: 'rule',
    found: [...new Set([here, ...near].filter((one) => one !== undefined))]
      .slice(0, 5)
      .map((one) => ({
        node: ref(core, one.id),
        fact: null,
        text: core.memory.nodes.get(one.id)!.name,
        path: pathRefs(core, view.spots.has(one.id) ? view : core.view(caller), one.id).map(
          (step) => step.name
        ),
        why: one.why
      })),
    place: params.parent ? { parent: ref(core, parent), why: 'You are here.' } : null
  }
}

const alikeName = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((word, i) => alike(word, b[i]!))

/** Exact, then spelling, then meaning. It says "same" only when nothing in the sentence is new. */
export function check(
  core: Core,
  caller: Caller,
  params: CheckParams,
  vector: Int8Array | null
): KnowledgeCheck {
  if (params.as === 'name' || (!params.as && content(params.text ?? '').length <= 3)) {
    return checkName(core, caller, params, vector)
  }
  const text = core.text(params.text, 'text', 20_000)
  const view = core.view(caller, core.structure(caller, params.structure))
  const hits = find(core, caller, text, { vector, limit: 12, kinds: ['node', 'fact'] }).filter(
    (hit) => hit.node !== null
  )
  const judged = hits.map((hit) => judge(core, text, hit))
  const same = judged.find((one) => one.same)
  const clash = judged.find((one) => one.clash)
  const best = [same, clash, ...judged].filter((one) => one !== undefined)
  const found = [...new Set(best)].slice(0, 5).map(({ hit }) => ({
    node: ref(core, hit.node!),
    fact:
      hit.kind === 'fact' ? core.store.get('select uid from fact where id=?', hit.ref)!.uid : null,
    text: hit.kind === 'fact' ? hit.body : hit.title,
    path: pathRefs(core, view.spots.has(hit.node!) ? view : core.view(caller), hit.node!).map(
      (step) => step.name
    ),
    why: hit.why
  }))
  const out = (verdict: KnowledgeCheck['verdict'], sure: number): KnowledgeCheck => ({
    verdict,
    sure,
    by: 'rule',
    found,
    place: placeFor(core, caller, params.parent, judged)
  })
  if (same) {
    return out('same', 0.95)
  }
  if (clash) {
    return out('contradiction', 0.7)
  }
  const related = judged.some((one) => one.shared > 0)
  const closest = Math.max(0, ...hits.map((hit) => hit.close))
  if (!related && (vector === null || closest < FAR)) {
    return out('new', vector === null ? 0.6 : 0.85)
  }
  return out('unsure', 0.5)
}

function judge(core: Core, text: string, hit: Found): Judged {
  const said = content(text)
  const entry = content(hit.kind === 'fact' ? hit.body : hit.title.split(' / ')[0]!)
  const near = hit.node === null ? '' : core.memory.nodes.get(hit.node)!.name
  const known = [...entry, ...content(hit.title), ...content(near)]
  const inEntry = said.filter((word) => known.some((other) => alike(word, other)))
  const covered = entry.filter((word) => said.some((other) => alike(word, other)))
  const numbers = (list: string[]): string[] => list.filter(isNumber)
  const allNumbers =
    numbers(entry).every((word) => said.includes(word)) &&
    numbers(said).every((word) => known.includes(word))
  const sameSense = negatives(text) === negatives(hit.body || hit.title)
  const otherNumbers = numbers(said).filter((word) => !known.includes(word)).length
  const cover = entry.length === 0 ? 0 : covered.length / entry.length
  const full = said.length > 0 && inEntry.length === said.length && cover >= COVER
  const close = hit.close === 0 || hit.close >= NEAR_ENOUGH
  const letters = said.filter((word) => !isNumber(word))
  const lettersKnown = letters.filter((word) => known.some((other) => alike(word, other)))
  const onlyValueDiffers =
    hit.kind === 'fact' &&
    letters.length > 0 &&
    lettersKnown.length === letters.length &&
    cover >= COVER &&
    (sameSense ? !allNumbers && otherNumbers === 1 : allNumbers)
  return {
    hit,
    same: full && allNumbers && sameSense && close,
    clash: onlyValueDiffers && entry.length >= 3,
    shared: inEntry.length
  }
}

function placeFor(
  core: Core,
  caller: Caller,
  parent: string | null | undefined,
  judged: Judged[]
): KnowledgeCheck['place'] {
  if (parent) {
    return { parent: ref(core, core.node(caller, parent).id), why: 'You are here.' }
  }
  const near = judged.find((one) => one.shared > 0) ?? judged[0]
  return near ? { parent: ref(core, near.hit.node!), why: 'The nearest thing in the tree.' } : null
}
