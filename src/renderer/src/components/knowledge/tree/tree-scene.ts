import type { LayoutAnswer } from './layout-state'
import type { Camera } from './tree-camera'
import type { TreeColors } from './tree-colors'
import type { DropAt } from './tree-drag'
import { NODE_H } from './tree-layout'
import type { TreeNode } from './tree-node'
import type { TreeStore } from './tree-store'

export const HALF = NODE_H / 2

export type Scene = {
  store: TreeStore
  layout: LayoutAnswer
  /** Where a node stands at this moment (it moves while a branch opens). */
  x: (handle: number) => number
  y: (handle: number) => number
  camera: Camera
  width: number
  height: number
  colors: TreeColors
  selected: string | null
  hover: number
  /** Nodes on the way to the selected one, or to the nodes an answer used. */
  path: ReadonlySet<string>
  /** Nodes an answer used. */
  lit: ReadonlySet<string>
  dragging: string | null
  drop: DropAt | null
  keyboard: boolean
  words: { drop: string }
}

export type View = { left: number; right: number; top: number; bottom: number }

/** First place in order[from..to) where `test` holds; `test` must stay true once it is true. */
export function firstWhere(from: number, to: number, test: (i: number) => boolean): number {
  let low = from
  let high = to
  while (low < high) {
    const middle = (low + high) >> 1
    if (test(middle)) {
      high = middle
    } else {
      low = middle + 1
    }
  }
  return low
}

export const shows = (scene: Scene, node: TreeNode): boolean =>
  !Number.isNaN(scene.layout.x[node.handle])
