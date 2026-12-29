import type { SyntheticEvent } from 'react'

// handlers do nothing for an event that did not come from a real tap or key (`isTrusted`): a click made by a script or by anything else is not a person's.
const HUMAN_ONLY_ATTR = 'data-human-only'

/** Spread on a control (and the card that holds it). */
export const humanOnly = { [HUMAN_ONLY_ATTR]: 'true' } as const

/** True for an event a person made. React's synthetic events carry the real one as `nativeEvent`. */
export const isHuman = (e: Event | SyntheticEvent): boolean =>
  ('nativeEvent' in e ? e.nativeEvent.isTrusted : e.isTrusted) === true

/** A handler that does nothing for an event that isn't a person's. */
export function onHuman<E extends SyntheticEvent>(fn: (e: E) => void): (e: E) => void {
  return (e) => {
    if (isHuman(e)) fn(e)
  }
}
