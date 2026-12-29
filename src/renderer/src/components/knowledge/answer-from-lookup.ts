import type { Answer, Card, Lookup } from './knowledge-types'

/** A look-up that is sure, in the shape the answer panel draws. The nodes it used light up. */
export function answerFromLookup(found: Lookup): Answer {
  return {
    kind: found.figures ? 'figures' : 'answer',
    text: found.text,
    used: found.used,
    light: found.used.map((one) => one.node),
    choices: [],
    open: null,
    figures: found.figures,
    nearest: [],
    asOf: found.asOf
  }
}

/**
 * What the older routing said where the look-up was not sure. A page to open, a choice between nodes and figures are
 * kept, because the look-up does not do those. A sentence it wrote is dropped: the tree "does not know this yet", and the
 * panel says so in its own words (an empty text), with the nearest nodes to look at.
 */
export function notSure(guess: Answer, cardOf: (id: string) => Card | undefined): Answer {
  if (guess.kind === 'open' || guess.kind === 'choose' || guess.kind === 'figures') {
    return guess
  }
  const near =
    guess.nearest.length > 0 ? guess.nearest : guess.used.flatMap((one) => cardOf(one.node) ?? [])
  return {
    kind: 'not_in_tree',
    text: guess.kind === 'not_in_tree' ? guess.text : '',
    used: [],
    light: [],
    choices: [],
    open: null,
    figures: null,
    nearest: near,
    asOf: null
  }
}
