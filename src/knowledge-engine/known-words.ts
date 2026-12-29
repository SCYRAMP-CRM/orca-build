import type { Core } from './core.ts'
import { askWordHeard, heardAs, isAskWord, sound, stem } from './ask-words.ts'
import { distance, isNumber, isStop } from './words.ts'

type Known = { change: number; at: number; roots: Set<string>; sounds: Map<string, string[]> }
const kept = new WeakMap<Core, Known>()
/** After a change the list may be this old; a new word is then only not corrected for a moment. */
const OLD_MS = 30_000

/** Every word the library holds, so a misheard word can be told from an unknown one. */
export function knownWords(core: Core): Known {
  const change = core.lastChange()
  const old = kept.get(core)
  if (old && (old.change === change || (Date.now() - old.at < OLD_MS && old.roots.size > 0))) {
    return old
  }
  const roots = new Set<string>()
  const sounds = new Map<string, string[]>()
  for (const { term } of core.store.all('select term from doc_vocab')) {
    const root = stem(term)
    if (roots.has(root)) {
      continue
    }
    roots.add(root)
    if (term.length >= 4 && !isNumber(term)) {
      const key = sound(term)
      sounds.set(key, [...(sounds.get(key) ?? []), term])
    }
  }
  const made = { change, at: Date.now(), roots, sounds }
  kept.set(core, made)
  return made
}

export const holds = (core: Core, word: string): boolean => knownWords(core).roots.has(stem(word))

/** "Marketing" is not the market: with a name like that, only the word itself counts. */
export const ownWord = (core: Core, word: string): boolean =>
  /...ing$/.test(word) &&
  !isAskWord(word) &&
  core.spelling.has(stem(word)) &&
  !core.store.get('select 1 from doc_vocab where term=?', word)

/** "site book" is SiteBook and "one cal" is 1cal, if the library has that word. */
export function joinWords(core: Core, list: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < list.length; i++) {
    const both = i + 1 < list.length ? list[i]! + list[i + 1]! : ''
    if (
      both.length >= 4 &&
      !isNumber(both) &&
      core.store.get('select 1 from doc_vocab where term=?', both)
    ) {
      out.push(both)
      i++
    } else {
      out.push(list[i]!)
    }
  }
  return out
}

/** A word that neither the library nor the rules know. */
export const isUnknown = (core: Core, word: string): boolean =>
  !isStop(word) && !isAskWord(word) && !holds(core, word)

/** The known words an unknown one may have been: spelt nearly so, or sounding the same. */
export function meantBy(core: Core, word: string): string[] {
  if (word.length < 4 || /\d/.test(word) || isAskWord(word) || holds(core, word)) {
    return []
  }
  const rule = askWordHeard(word)
  if (rule) {
    return [rule]
  }
  const said = heardAs(word)
  const within = (part: number) => (other: string) =>
    distance(said, heardAs(other)) <= said.length * part
  const alike = (knownWords(core).sounds.get(sound(word)) ?? []).filter(within(0.4))
  return [...new Set([...alike, ...core.spelling.near(word).filter(within(0.25))])]
}
