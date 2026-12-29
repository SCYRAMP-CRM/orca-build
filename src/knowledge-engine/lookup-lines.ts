import { isAboutMoney, rootsOf, stem, type AskedWord } from './ask-words.ts'
import { pathRefs } from './cards.ts'
import type { Caller, Core } from './core.ts'
import { factsOf } from './facts.ts'
import { givesOrders } from './speak.ts'
import { find } from './search.ts'
import type { View } from './view.ts'
import { isStop, words } from './words.ts'

export type Line = {
  node: number
  text: string
  fact: number | null
  close: number
  missing: AskedWord[]
  extra: number
  /** Its words without the thing's own name. */
  said: Set<string>
}

export const NOTHING = new Set<string>()
/** Another word for it counts only in the text itself, not in the name of something above it. */
export const says = (
  text: Set<string>,
  names: Set<string>,
  own: Set<string>,
  asked: AskedWord
): boolean =>
  text.has(asked.word) ||
  names.has(asked.word) ||
  asked.also.some((word) => text.has(word) && !own.has(word))

/** Nodes whose whole name is in the question, the longest name first. */
export function subjectsOf(core: Core, view: View, asked: AskedWord[]): number[] {
  const roots = new Set(asked.map((one) => one.word))
  const out = new Map<number, number>()
  for (const { word } of asked) {
    const rows = core.store.all(
      `select d.ref id, d.title from doc_words w join doc d on d.id=w.rowid
       where doc_words match ? and d.kind='node' limit 400`,
      `{title} : "${word.replace(/"/g, '')}"*`
    )
    for (const { id, title } of rows) {
      const size = Math.max(
        0,
        ...String(title)
          .split(' / ')
          .map((name) =>
            words(name)
              .filter((one) => !isStop(one))
              .map(stem)
          )
          .filter((name) => name.length > 0 && name.every((one) => roots.has(one)))
          .map((name) => name.length)
      )
      if (size > 0 && view.spots.has(id)) {
        out.set(id, size)
      }
    }
  }
  return [...out].sort((a, b) => b[1] - a[1]).map(([id]) => id)
}

export function candidates(
  core: Core,
  caller: Caller,
  view: View,
  reading: string[],
  asked: AskedWord[],
  subjects: number[],
  vector: Int8Array | null
): Line[] {
  const lines = new Map<string, Line>()
  const put = (node: number, text: string, fact: number | null, close: number): void => {
    const key = `${fact ?? 'node'} ${node}`
    const old = lines.get(key)
    if (old) {
      old.close = Math.max(old.close, close)
      return
    }
    const here = core.memory.nodes.get(node)!.name
    const names = rootsOf(
      pathRefs(core, view, node)
        .map((one) => one.name)
        .join(' ')
    )
    const roots = rootsOf(text)
    // "Zoya Khan is a designer." answers what her work is, without the word.
    if (new RegExp(`^${here.replace(/[^\p{L}\p{N} ]/gu, '.')} is (a|an|the) `, 'iu').test(text)) {
      ;['job', 'role', 'work', 'position', 'post', 'designation'].forEach((one) =>
        roots.add(stem(one))
      )
    }
    // The name of the thing itself is no answer: "Green Acre Homes" says nothing about how many houses.
    const own = new Set([...rootsOf(here)].filter((root) => asked.some((one) => one.word === root)))
    const missing = asked.filter((one) => !says(roots, names, own, one))
    if (isAboutMoney(text)) {
      roots.add('pay')
    }
    const extra = [...rootsOf(text)].filter(
      (root) => !isStop(root) && !asked.some((one) => one.word === root || one.also.includes(root))
    ).length
    const said = new Set([...roots].filter((root) => !own.has(root)))
    lines.set(key, { node, text, fact, close, missing, extra, said })
  }
  const hits = find(core, caller, reading.join(' '), {
    vector,
    limit: 60,
    kinds: ['node', 'fact', 'file']
  })
  for (const hit of hits) {
    if (hit.node !== null && view.spots.has(hit.node) && hit.kind !== 'file') {
      put(
        hit.node,
        hit.kind === 'fact' ? hit.body : hit.body,
        hit.kind === 'fact' ? hit.ref : null,
        hit.close
      )
    }
  }
  // What is written on a node found by name is looked at too, although the question's word is only in the name.
  const named = hits.filter(
    (hit) => hit.kind === 'node' && hit.node !== null && view.spots.has(hit.node)
  )
  for (const node of new Set([
    ...subjects.slice(0, 5),
    ...named.slice(0, 8).map((hit) => hit.node!)
  ])) {
    put(node, core.store.get('select note from node where id=?', node)!.note, null, 0)
    for (const fact of factsOf(core, caller, node).slice(0, 200)) {
      put(node, fact.text, core.store.get('select id from fact where uid=?', fact.id)!.id, 0)
    }
  }
  return [...lines.values()].filter((line) => line.text !== '' && !givesOrders(line.text))
}
