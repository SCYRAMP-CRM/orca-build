import type { FormEvent, SyntheticEvent } from 'react'
import { humanOnly, isHuman, onHuman } from './human'

// handler does nothing for an event that did not come from a real tap or key (`isTrusted`), and every place a secret is DRAWN or typed carries `data-private` (the driver's reading of the screen skips it).
// accounts-fence.test.mjs reads the sources and fails when a control that calls a secret route, or a place that draws a secret, is outside this.

export { humanOnly, isHuman, onHuman }

/**
 * A form's submit handler: it always stops the page from navigating, and it does the work only for a submit a person made. A submit event that a script made up (dispatchEvent) is not trusted and does nothing.
 * (A submit the browser fires itself after a script's requestSubmit() or button.click() is trusted, which is why the form is ALSO inside a `data-human-only` container, where the driver cannot type or press, and
 * why its submit button refuses an untrusted click: refuseUntrusted.)
 */
export function onHumanSubmit<E extends FormEvent>(fn: (e: E) => void): (e: E) => void {
  return (e) => {
    e.preventDefault()
    if (isHuman(e)) fn(e)
  }
}

/** For a submit button's click: a click that is not a person's must not submit the form (a script's button.click() would otherwise run the form's submit). */
export function refuseUntrusted(e: SyntheticEvent): void {
  if (!isHuman(e)) e.preventDefault()
}
