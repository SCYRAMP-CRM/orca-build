import type { Transition } from '../motion'

// DESIGN.md › Motion. Never inline a duration, easing or spring: take it from here.
// Springs are time-based (visualDuration), so they feel the same at 60 and 120Hz.
export const spring = {
  press: { type: 'spring', visualDuration: 0.16, bounce: 0 },
  indicator: { type: 'spring', visualDuration: 0.28, bounce: 0 },
  popover: { type: 'spring', visualDuration: 0.22, bounce: 0 },
  smooth: { type: 'spring', visualDuration: 0.32, bounce: 0 },
  layout: { type: 'spring', visualDuration: 0.36, bounce: 0 },
  sheet: { type: 'spring', visualDuration: 0.4, bounce: 0 },
  // The only spring allowed to bounce: switch thumbs and icon swaps.
  toggle: { type: 'spring', visualDuration: 0.22, bounce: 0.08 }
} satisfies Record<string, Transition>

export type Bezier = [number, number, number, number]
export const ease: Record<'standard' | 'outExpo' | 'exit', Bezier> = {
  standard: [0.2, 0, 0, 1],
  outExpo: [0.16, 1, 0.3, 1],
  exit: [0.4, 0, 1, 1]
}

/** Seconds, as motion takes them. */
export const dur = {
  instant: 0.09,
  fast: 0.14,
  base: 0.2,
  moderate: 0.26,
  slow: 0.34,
  pageExit: 0.12
}

export const scale = {
  press: 0.97,
  pressCard: 0.99,
  pressIcon: 0.92,
  enter: 0.96,
  exit: 0.98,
  swap: 0.6,
  squash: 1.12
}
export const distance = { nudge: 2, sm: 4, md: 8, lg: 16, push: 24 }
export const stagger = { step: 0.03, delay: 0.06, maxItems: 8 }

/** DESIGN.md › Motion › gesture: a bottom sheet is dismissed past 30% of its height or faster than 500px/s; 0.2 is the rubber band. */
export const gesture = { sheetDismissOffset: 0.3, sheetDismissVelocity: 500, dragElastic: 0.2 }

/** Delay for the i-th item of a first-mount list: items past the cap arrive with the last one. */
export const staggerDelay = (i: number) =>
  stagger.delay + Math.min(i, stagger.maxItems - 1) * stagger.step

// frame does not show as a jump. A dropped row settles from this scale to 1 over dur.base. Nothing bounces (only the toggle does).
export const drag = { followTau: 0.05, lift: 1.02, settleFrom: 1.02 }
