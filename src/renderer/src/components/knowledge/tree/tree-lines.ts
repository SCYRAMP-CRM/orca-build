import { ROW, STEP_INDENT } from './tree-layout'
import { firstWhere, HALF, shows, type Scene, type View } from './tree-scene'
import type { TreeNode } from './tree-node'

type Line = [number, number, number, number]

/** Where the arrow between two steps below each other stands, from the left edge of the box. */
const DOWN_AT = 14

/** Draws the lines and answers the steps whose arrow is on the screen. */
export function drawLines(c: CanvasRenderingContext2D, scene: Scene, view: View): number[] {
  const { layout, y, store, camera } = scene
  const { order, bands, parent } = layout
  /** Steps whose arrow is on the screen. */
  const arrows: number[] = []
  const apart = 1.5 / camera.k
  const crowded = ROW * camera.k < 3
  c.beginPath()
  for (let b = 0; b + 1 < bands.length; b++) {
    const end = bands[b + 1]
    const start = bands[b]
    if (start === end || parent[order[start]] < 0) {
      continue
    }
    const lowest = (i: number): number => Math.max(y(order[i]), y(parent[order[i]]) + HALF)
    let i = firstWhere(start, end, (at) => lowest(at) >= view.top)
    while (i < end) {
      const handle = order[i]
      const above = parent[handle]
      const cy = y(handle)
      if (Math.min(cy, y(above)) > view.bottom) {
        break
      }
      const node = store.byHandle[handle]
      const from = store.byHandle[above]
      if (node && from) {
        const [x1, y1, x2, y2] = lineTo(scene, node, from, i > start ? order[i - 1] : -1)
        if (Math.max(x1, x2) >= view.left && Math.min(x1, x2) <= view.right) {
          c.moveTo(x1, y1)
          c.lineTo(x2, y2)
          if (node.card.rel === 'step' && node.kind === 'node') {
            arrows.push(handle)
          }
        }
      }
      // A long branch sends many lines past the edge of the screen; those are thinned out by their distance.
      const beyond = cy < view.top ? view.top - cy : cy > view.bottom ? cy - view.bottom : 0
      const skip = Math.max(crowded ? apart : 0, beyond / 12)
      i = skip > ROW || crowded ? firstWhere(i + 1, end, (at) => y(order[at]) >= cy + skip) : i + 1
    }
  }
  c.stroke()
  return arrows
}

export function drawArrows(
  c: CanvasRenderingContext2D,
  scene: Scene,
  steps: readonly number[]
): void {
  const { x, y, store, path, lit, colors, camera } = scene
  if (camera.k <= 0.25) {
    return
  }
  for (const strong of [false, true]) {
    c.fillStyle = strong ? colors.text : colors.line
    c.beginPath()
    for (const handle of steps) {
      const { key, parent } = store.byHandle[handle]!
      if ((path.has(key) || lit.has(key)) !== strong) {
        continue
      }
      if (parent?.card.rel === 'step') {
        const middle = x(handle) + DOWN_AT
        const tip = y(handle) - HALF - 1
        c.moveTo(middle, tip)
        c.lineTo(middle - 4.5, tip - 8)
        c.lineTo(middle + 4.5, tip - 8)
      } else {
        const tip = x(handle) - 1
        const middle = y(handle)
        c.moveTo(tip, middle)
        c.lineTo(tip - 8, middle - 4.5)
        c.lineTo(tip - 8, middle + 4.5)
      }
    }
    c.fill()
  }
}

/** The way to the chosen node and to the nodes an answer used, stronger than the other lines. */
export function drawPath(c: CanvasRenderingContext2D, scene: Scene): void {
  const { store, path, lit, colors, camera } = scene
  if (path.size === 0) {
    return
  }
  c.strokeStyle = colors.text
  c.lineWidth = 2 / Math.max(camera.k, 0.5)
  c.beginPath()
  for (const key of new Set([...path, ...lit])) {
    const node = store.get(key)
    const from = node?.parent
    if (node && from && path.has(from.key) && shows(scene, node) && shows(scene, from)) {
      const before = from.kids?.[from.kids.indexOf(node) - 1]
      const [x1, y1, x2, y2] = lineTo(scene, node, from, before ? before.handle : -1)
      c.moveTo(x1, y1)
      c.lineTo(x2, y2)
    }
  }
  c.stroke()
}

function lineTo(scene: Scene, node: TreeNode, from: TreeNode, before: number): Line {
  const { x, y, layout, store } = scene
  const cx = x(node.handle)
  const cy = y(node.handle)
  if (node.card.rel === 'step' && node.kind === 'node') {
    const earlier =
      before >= 0 && layout.parent[before] === from.handle ? store.byHandle[before] : undefined
    const left = earlier ?? from
    if (from.card.rel === 'step') {
      // The steps of a step stand below each other.
      return [cx + DOWN_AT, y(left.handle) + HALF, cx + DOWN_AT, cy - HALF - 7]
    }
    return [x(left.handle) + left.width, y(left.handle), cx - 7, cy]
  }
  if (from.card.rel === 'step') {
    return [x(from.handle) + STEP_INDENT / 2, y(from.handle) + HALF, cx, cy]
  }
  return [x(from.handle) + from.width, y(from.handle), cx, cy]
}

/** The thin line from the outline at the old place to where the node stands now. */
export function drawMoves(
  c: CanvasRenderingContext2D,
  scene: Scene,
  seen: readonly number[]
): void {
  const { store, x, y, layout, colors, camera } = scene
  const done = new Set<string>()
  c.strokeStyle = colors.moved
  c.lineWidth = 1 / camera.k
  c.beginPath()
  for (const handle of seen) {
    const node = store.byHandle[handle]!
    if (node.kind !== 'ghost' && node.card.mark !== 'moved') {
      continue
    }
    const ghost = store.get(`~${node.card.id}`)
    const now = store.get(node.card.id)
    if (!ghost || !now || done.has(now.key)) {
      continue
    }
    done.add(now.key)
    if (Number.isNaN(layout.x[ghost.handle]) || Number.isNaN(layout.x[now.handle])) {
      continue
    }
    const up = y(now.handle) < y(ghost.handle)
    c.moveTo(x(ghost.handle) + ghost.width / 2, y(ghost.handle) + (up ? -HALF : HALF))
    c.lineTo(x(now.handle) + now.width / 2, y(now.handle) + (up ? HALF : -HALF))
  }
  c.stroke()
}
