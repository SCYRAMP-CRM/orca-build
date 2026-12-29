import type { Card } from '../knowledge-types'

export type TreeNode = {
  readonly handle: number
  readonly key: string
  /** `more` is the line "1,200 more" at the end of a long branch. */
  readonly kind: 'node' | 'ghost' | 'more'
  card: Card
  parent: TreeNode | null
  /** null = not fetched yet. */
  kids: TreeNode[] | null
  /** Where the next page starts, when there is one. */
  next: string | null
  open: boolean
  name: string
  nameWidth: number
  word: string
  badge: string
  width: number
}

export type Words = {
  moved: string
  /** In a tree from blank there is no outline at the old place, so the word names it. */
  inMain: (parent: string) => string
  yours: string
  new: string
  ghost: string
  more: (count: number) => string
}

export const keyOf = (card: Card): string => (card.ghost ? `~${card.id}` : card.id)

/** A step carries its number, unless its name already says it. */
export function nameOf(card: Card): string {
  return card.step === null || /^(step\s*)?\d/i.test(card.name)
    ? card.name
    : `${card.step}  ${card.name}`
}

/** The line "1,200 more" at the end of a branch that comes in pages. */
export function moreCard(parentId: string): Card {
  return {
    id: `+${parentId}`,
    name: '',
    kind: 'more',
    parent: parentId || null,
    rel: 'part',
    step: null,
    order: '',
    children: 0,
    below: 0,
    mark: null,
    main: null,
    ghost: false,
    changedAt: '',
    missing: [],
    shared: false
  }
}
