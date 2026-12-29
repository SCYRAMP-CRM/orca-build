import type { LayoutAnswer } from './layout-state'
import type { Camera } from './tree-camera'
import { NODE_H } from './tree-layout'
import type { TreeNode } from './tree-node'
import type { TreeStore } from './tree-store'

const HALF = NODE_H / 2
export type Hit = { node: TreeNode; part: 'name' | 'fold' }
type Shown = {
  layout: LayoutAnswer
  store: TreeStore
  camera: Camera
  x: (handle: number) => number
  y: (handle: number) => number
}

/** What is at this place of the canvas: the name of a node, or the part that opens and closes it. */
export function hitAt(shown: Shown, px: number, py: number, touch: boolean): Hit | null {
  const { store, camera } = shown
  const { order, bands } = shown.layout
  const x = (px - camera.tx) / camera.k
  const y = (py - camera.ty) / camera.k
  const slack = (touch ? 10 : 3) / camera.k
  const beside = (touch ? 26 : 16) / Math.max(camera.k, 0.6)
  let best: (Hit & { off: number }) | null = null
  for (let b = 0; b + 1 < bands.length; b++) {
    let low = bands[b]
    let high = bands[b + 1]
    while (low < high) {
      const middle = (low + high) >> 1
      if (shown.y(order[middle]) < y - HALF - slack) {
        low = middle + 1
      } else {
        high = middle
      }
    }
    for (let i = low; i < bands[b + 1]; i++) {
      const node = store.byHandle[order[i]]
      const off = Math.abs(shown.y(order[i]) - y)
      if (off > HALF + slack) {
        break
      }
      const left = shown.x(order[i])
      if (!node || x < left - slack || x > left + node.width + beside) {
        continue
      }
      const badge = node.badge ? node.width - 12 - (node.badge.length * 8 + 6) : node.width
      const past = x - left
      const opens = node.kind === 'node' && node.card.children > 0
      const inside = past <= node.width + slack
      if (!inside && !(opens && node.open)) {
        continue
      }
      const part =
        opens && (node.badge ? past >= badge : !inside || past > node.width - 6) ? 'fold' : 'name'
      if (best === null || off < best.off) {
        best = { node, part, off }
      }
    }
  }
  return best
}

/** The nodes on the screen; none when they are too small to read. */
export function nodesOn(shown: Shown, width: number, height: number): TreeNode[] {
  const { layout, store } = shown
  const { k, tx, ty } = shown.camera
  const found: TreeNode[] = []
  for (const handle of k < 0.35 ? [] : layout.order) {
    const y = layout.y[handle] * k + ty
    const x = layout.x[handle] * k + tx
    const node = store.byHandle[handle]
    if (node && y > -40 && y < height + 40 && x < width && x + node.width * k > 0) {
      found.push(node)
    }
  }
  return found
}

/** The box of a node in the layout, or null when it has no place. */
export function placeOf(
  { x, y }: LayoutAnswer,
  node: TreeNode | undefined
): { x: number; y: number; width: number } | null {
  return node && !Number.isNaN(x[node.handle] ?? Number.NaN)
    ? { x: x[node.handle], y: y[node.handle], width: node.width }
    : null
}
