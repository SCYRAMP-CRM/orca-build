import type { KnowledgeAnswer, KnowledgeLookup } from '../shared/knowledge/knowledge-types.ts'
import {
  askedWords,
  countedIn,
  oneWay,
  hasForm,
  rootsOf,
  samePeriod,
  wantOf,
  type AskedWord,
  type Want
} from './ask-words.ts'
import { ref } from './cards.ts'
import { REMOVED } from './clean.ts'
import { reader, type Caller, type Core } from './core.ts'
import { forReader, toFact } from './facts.ts'
import { isUnknown, joinWords, meantBy, ownWord } from './known-words.ts'
import { type Line, NOTHING, candidates, says, subjectsOf } from './lookup-lines.ts'
import { sums } from './lookup-sums.ts'
import { OWNER } from './memory.ts'
import { answeredLike } from './questions.ts'
import { asOfWords, givesOrders, spoken, withoutQuestion } from './speak.ts'
import { isStop, words } from './words.ts'

/**
 * Stricter than `ask`: it is spoken aloud with nobody to check it, so a wrong answer is worse than none.
 * Every word of the question must be accounted for, and the answer must have the form that was asked for.
 * Letting one word be left over when the meaning was close was measured: no answer more, wrong ones more.
 */
export type LookupParams = { q: string; node?: string }

export function lookup(
  core: Core,
  caller: Caller,
  params: LookupParams,
  vector: Int8Array | null
): KnowledgeLookup {
  const q = oneWay(core.text(params.q, 'q', 2000))
    .replace(/\bfloor (area|space)\b/gi, 'area')
    .replace(/\bwithout (paying|any cost|cost|charge)\b/gi, 'free')
  const view = core.view(caller)
  const owner = reader(caller) === OWNER
  const heard = joinWords(core, words(q))
  const counted = owner ? sums(core, q) : null
  if (counted) {
    return counted
  }
  const same = owner ? answeredLike(core, q, vector) : null
  if (same && !same.text.includes(REMOVED) && !givesOrders(same.text)) {
    return found(core, caller, [{ node: same.node, text: same.text, fact: same.fact }])
  }
  const want = wantOf(q)
  const readings = readingsOf(core, heard)
  let near: number | null = null
  for (const reading of readings) {
    const asked = askedWords(reading, (word) => ownWord(core, word))
    if (asked.length === 0) {
      continue
    }
    const subjects = subjectsOf(core, view, asked)
    near ??= subjects[0] ?? null
    const lines = candidates(core, caller, view, reading, asked, subjects, vector)
    const best = choose(core, lines, asked, want, onlyNamed(core, asked, subjects), heard.join(' '))
    if (best.length > 0) {
      return found(core, caller, best)
    }
  }
  return nothing(core, near)
}

/** "Where is the Indore office?" names a thing and nothing about it: then only what is written there counts. */
function onlyNamed(core: Core, asked: AskedWord[], subjects: number[]): number | null {
  const [first] = subjects
  const name = first === undefined ? null : rootsOf(core.memory.nodes.get(first)!.name)
  return name && asked.every((one) => name.has(one.word)) ? first! : null
}

/** The words as heard, with each unknown word replaced by what it may have been; at most a few readings. */
function readingsOf(core: Core, heard: string[]): string[][] {
  let out: string[][] = [[]]
  let before = ''
  for (const word of heard) {
    const alone = isStop(word) ? [] : meantBy(core, word)
    // "in door" may be one name that was heard as two words.
    const joined = before && isUnknown(core, word) ? meantBy(core, before + word) : []
    before = word
    const forms = alone.length > 0 ? alone.slice(0, 4) : [word]
    out = out
      .flatMap((one) => [
        ...joined.slice(0, 2).map((form) => [...one.slice(0, -1), form]),
        ...forms.map((form) => [...one, form])
      ])
      .slice(0, 8)
  }
  return out
}

function choose(
  core: Core,
  lines: Line[],
  asked: AskedWord[],
  want: Want,
  named: number | null,
  q: string
): { node: number; text: string; fact: number | null }[] {
  const roots = asked.flatMap((one) => [one.word, ...one.also])
  const counted = countedIn(q)
  const fit = lines.filter(
    (line) =>
      hasForm(want, withoutQuestion(line.text), roots) &&
      samePeriod(want, q, line.text) &&
      (!counted || says(line.said, NOTHING, NOTHING, counted))
  )
  // Asked only for a person, the answer is who they are, not any line about them.
  const person = named !== null && want === null && core.memory.nodes.get(named)!.kind === 'person'
  const full = fit
    .filter(
      (line) =>
        line.missing.length === 0 &&
        (named === null || line.node === named) &&
        (!person || about(line) > 0)
    )
    .sort(
      (a, b) =>
        (named !== null && want === null ? about(b) - about(a) : 0) ||
        a.extra - b.extra ||
        b.close - a.close
    )
  const [best] = full
  // Several things fit the question equally well, and it named none of them: any one would be a guess.
  const others = full.filter((line) => line.node !== best?.node && line.extra <= best!.extra + 1)
  const roots1 = new Set(asked.map((one) => one.word))
  const nameSaid =
    best &&
    [...rootsOf(core.memory.nodes.get(best.node)!.name)].every(
      (root) => isStop(root) || roots1.has(root)
    )
  return best && (others.length === 0 || nameSaid) ? [best] : []
}

/** What a thing is comes before what else is written about it. */
const about = (line: Line): number =>
  line.fact === null ? 2 : / is (a|an|the) | handles /.test(line.text) ? 1 : 0

function found(
  core: Core,
  caller: Caller,
  lines: { node: number; text: string; fact: number | null }[]
): KnowledgeLookup {
  const owner = reader(caller) === OWNER
  const used: KnowledgeAnswer['used'] = lines.map((line) => {
    const row =
      line.fact === null ? null : core.store.get('select * from fact where id=?', line.fact)!
    const fact = row ? forReader(owner, toFact(core, row)) : null
    return {
      node: core.memory.nodes.get(line.node)!.uid,
      fact: fact?.id ?? null,
      text: line.text,
      source: fact?.source ?? null
    }
  })
  const [first] = lines
  const source = used[0]!.source
  const text = lines.map((line) => withoutQuestion(line.text)).join(' ')
  const asOf = source && source.kind !== 'typed' && source.kind !== 'voice' ? source.at : null
  return {
    verdict: 'sure',
    text,
    say: spoken(text) + (asOf ? ` ${asOfWords(asOf)}` : ''),
    used,
    about: ref(core, first!.node),
    asOf,
    figures: null
  }
}

function nothing(core: Core, near: number | null): KnowledgeLookup {
  const about = near === null ? null : ref(core, near)
  return {
    verdict: about ? 'near' : 'none',
    text: about
      ? `${about.name} is in the library, but not that.`
      : 'The library does not have that.',
    say: about ? `I know ${about.name}, but not that.` : "I don't have that in the library.",
    used: [],
    about,
    asOf: null,
    figures: null
  }
}
