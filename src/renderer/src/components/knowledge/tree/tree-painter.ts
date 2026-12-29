import type { DropAt } from './tree-drag'
import { NODE_H, ROW } from './tree-layout'
import { drawArrows, drawLines, drawMoves, drawPath } from './tree-lines'
import { firstWhere, HALF, shows, type Scene, type View } from './tree-scene'
import type { TreeNode } from './tree-node'
import { FONT_FAMILY, fitText, NODE_FONT, PAD, WORD_GAP } from './tree-text'

/** Under this zoom the 13 px names cannot be read: boxes become bars and names keep a fixed size where there is room. */
const READABLE = 0.5
/**
 * Draws what is on the screen and nothing else. A band (one column) is sorted from top to bottom, so the first and the
 * last visible node are found by halving, and far out only one node per pixel row is drawn: the work follows the size
 * of the screen, not the size of the tree. Answers how many boxes were drawn.
 */
export function paintTree(c: CanvasRenderingContext2D, ratio: number, scene: Scene): number {
  const { layout, camera, width, height, colors } = scene
  const { k, tx, ty } = camera
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.fillStyle = colors.background
  c.fillRect(0, 0, width, height)
  if (layout.order.length === 0) {
    return 0
  }
  c.setTransform(ratio * k, 0, 0, ratio * k, ratio * tx, ratio * ty)
  const view = {
    left: -tx / k,
    right: (width - tx) / k,
    top: -ty / k,
    bottom: (height - ty) / k
  }
  const seen = visible(scene, view)
  c.lineWidth = 1.2 / Math.max(k, 0.35)
  c.strokeStyle = colors.line
  const arrows = drawLines(c, scene, view)
  drawPath(c, scene)
  drawArrows(c, scene, arrows)
  if (k < READABLE) {
    drawBars(c, scene, seen)
    drawFarNames(c, ratio, scene, seen)
  } else {
    drawMoves(c, scene, seen)
    drawBoxes(c, scene, seen)
  }
  if (scene.drop) {
    drawDrop(c, scene, scene.drop)
  }
  return seen.length
}

function visible(scene: Scene, view: View): number[] {
  const { layout, x, y, store, camera } = scene
  const { order, bands } = layout
  const found: number[] = []
  const apart = 1.5 / camera.k
  const crowded = ROW * camera.k < 3
  for (let b = 0; b + 1 < bands.length; b++) {
    const end = bands[b + 1]
    let i = firstWhere(bands[b], end, (at) => y(order[at]) + HALF >= view.top)
    while (i < end) {
      const handle = order[i]
      const at = y(handle)
      if (at - HALF > view.bottom) {
        break
      }
      const left = x(handle)
      const node = store.byHandle[handle]
      if (node && left <= view.right && left + node.width >= view.left) {
        found.push(handle)
      }
      i = crowded ? firstWhere(i + 1, end, (next) => y(order[next]) >= at + apart) : i + 1
    }
  }
  return found
}

function drawBars(c: CanvasRenderingContext2D, scene: Scene, seen: readonly number[]): void {
  const { store, x, y, colors, selected, lit, camera } = scene
  const tall = Math.max(NODE_H * 0.5, Math.min(NODE_H, 2 / camera.k))
  c.fillStyle = colors.node
  c.beginPath()
  for (const handle of seen) {
    c.rect(x(handle), y(handle) - tall / 2, store.byHandle[handle]!.width, tall)
  }
  c.fill()
  for (const handle of seen) {
    const node = store.byHandle[handle]!
    const mark = markColor(scene, node)
    if (mark) {
      c.fillStyle = mark
      c.fillRect(x(handle), y(handle) - tall / 2, node.width, tall)
    }
  }
  // Never thinned out: what was chosen or lit stays visible at any distance.
  c.fillStyle = colors.selected
  for (const key of selected ? [...lit, selected] : lit) {
    const node = store.get(key)
    if (node && shows(scene, node)) {
      c.fillRect(x(node.handle), y(node.handle) - tall / 2, node.width, tall)
    }
  }
}

/** Far out: names in a fixed small size, only where a row is tall enough for them. */
function drawFarNames(
  c: CanvasRenderingContext2D,
  ratio: number,
  scene: Scene,
  seen: readonly number[]
): void {
  const { store, x, y, camera, colors, layout, selected, lit } = scene
  const SIZE = 11
  const rows = new Map<number, number>()
  c.setTransform(ratio, 0, 0, ratio, 0, 0)
  c.font = `500 ${SIZE}px ${FONT_FAMILY}`
  c.textBaseline = 'middle'
  for (const handle of seen) {
    const node = store.byHandle[handle]!
    const left = x(handle) * camera.k + camera.tx
    const middle = y(handle) * camera.k + camera.ty
    // One band is one column of names; the last name written there decides whether the next one still fits.
    const column = Math.round(x(handle))
    if (middle - (rows.get(column) ?? -Infinity) < SIZE + 3) {
      continue
    }
    const firstKid = node.open ? node.kids?.[0] : undefined
    const room =
      firstKid && layout.parent[firstKid.handle] === handle
        ? (x(firstKid.handle) - x(handle)) * camera.k - 6
        : 150
    if (room < 34) {
      continue
    }
    rows.set(column, middle)
    const { text, width } = fitText(node.card.name, (room * 13) / SIZE)
    const wide = (width * SIZE) / 13
    const strong = node.key === selected || lit.has(node.key)
    c.fillStyle = strong ? colors.selected : colors.background
    c.fillRect(left - 1, middle - SIZE / 2 - 2, wide + 5, SIZE + 4)
    c.fillStyle = strong ? colors.selectedText : colors.text
    c.fillText(text, left + 1, middle + 1)
  }
}

function markColor({ colors }: Scene, node: TreeNode): string | null {
  return node.kind === 'node' && node.card.mark !== null ? colors[node.card.mark] : null
}

function drawBoxes(c: CanvasRenderingContext2D, scene: Scene, seen: readonly number[]): void {
  const { store, x, y, colors, camera, selected, lit, path, hover, dragging } = scene
  const plain: number[] = []
  const special: number[] = []
  for (const handle of seen) {
    const node = store.byHandle[handle]!
    if (
      node.kind !== 'node' ||
      node.card.mark !== null ||
      node.key === selected ||
      node.key === dragging ||
      handle === hover ||
      lit.has(node.key) ||
      path.has(node.key)
    ) {
      special.push(handle)
    } else {
      plain.push(handle)
    }
  }
  const box = (handle: number): void =>
    c.roundRect(x(handle), y(handle) - HALF, store.byHandle[handle]!.width, NODE_H, 5)
  c.fillStyle = colors.node
  c.beginPath()
  plain.forEach(box)
  c.fill()
  c.font = NODE_FONT
  c.textBaseline = 'middle'
  c.fillStyle = colors.text
  for (const handle of plain) {
    c.fillText(store.byHandle[handle]!.name, x(handle) + PAD, y(handle) + 1)
  }
  c.fillStyle = colors.dim
  for (const handle of plain) {
    extras(c, store.byHandle[handle]!, x(handle), y(handle) + 1, colors.dim, colors.dim)
  }
  for (const handle of special) {
    const node = store.byHandle[handle]!
    const chosen = node.key === selected || lit.has(node.key)
    const mark = markColor(scene, node)
    c.beginPath()
    box(handle)
    if (node.kind !== 'node' || node.key === dragging) {
      c.fillStyle = handle === hover && node.kind === 'more' ? colors.hover : colors.background
      c.fill()
      if (node.kind !== 'more') {
        c.setLineDash([3, 3])
      }
      c.lineWidth = 1 / camera.k
      c.strokeStyle = colors.ghostLine
      c.stroke()
      c.setLineDash([])
      c.fillStyle = colors.dim
      c.fillText(node.name, x(handle) + PAD, y(handle) + 1)
      extras(c, node, x(handle), y(handle) + 1, colors.moved, colors.dim)
      continue
    }
    c.fillStyle = chosen ? colors.selected : handle === hover ? colors.hover : colors.node
    c.fill()
    if (mark) {
      c.strokeStyle = mark
      c.lineWidth = 1.5 / camera.k
      c.stroke()
    } else if (path.has(node.key) && !chosen) {
      c.strokeStyle = colors.text
      c.lineWidth = 1 / camera.k
      c.stroke()
    }
    if (scene.keyboard && node.key === selected) {
      c.beginPath()
      c.roundRect(x(handle) - 3, y(handle) - HALF - 3, node.width + 6, NODE_H + 6, 8)
      c.strokeStyle = colors.text
      c.lineWidth = 1.5 / camera.k
      c.stroke()
    }
    c.fillStyle = chosen ? colors.selectedText : colors.text
    c.fillText(node.name, x(handle) + PAD, y(handle) + 1)
    const dim = chosen ? colors.selectedDim : colors.dim
    extras(c, node, x(handle), y(handle) + 1, chosen ? dim : (mark ?? dim), dim)
  }
}

function extras(
  c: CanvasRenderingContext2D,
  node: TreeNode,
  x: number,
  y: number,
  wordColor: string,
  badgeColor: string
): void {
  let at = x + PAD + node.nameWidth
  if (node.word) {
    c.fillStyle = wordColor
    c.fillText(node.word, at + WORD_GAP, y)
    at = x + node.width - PAD
  }
  if (node.badge) {
    c.fillStyle = badgeColor
    if (node.word) {
      c.textAlign = 'right'
      c.fillText(node.badge, at, y)
      c.textAlign = 'left'
    } else {
      c.fillText(node.badge, at + 9, y)
    }
  }
}

function drawDrop(c: CanvasRenderingContext2D, scene: Scene, drop: DropAt): void {
  const { colors, camera, words } = scene
  const { text, width } = fitText(drop.name, 220)
  c.font = NODE_FONT
  c.textBaseline = 'middle'
  const word = c.measureText(words.drop).width
  if (drop.from) {
    c.strokeStyle = colors.text
    c.lineWidth = 1.5 / camera.k
    c.setLineDash([5, 4])
    c.beginPath()
    c.moveTo(drop.from.x, drop.from.y)
    c.lineTo(drop.x, drop.y)
    c.stroke()
    c.setLineDash([])
  }
  c.beginPath()
  c.roundRect(drop.x, drop.y - HALF, width + word + PAD * 2 + WORD_GAP, NODE_H, 5)
  c.fillStyle = colors.background
  c.fill()
  c.setLineDash([3, 3])
  c.strokeStyle = colors.text
  c.lineWidth = 1 / camera.k
  c.stroke()
  c.setLineDash([])
  c.fillStyle = colors.text
  c.fillText(text, drop.x + PAD, drop.y + 1)
  c.fillStyle = colors.dim
  c.fillText(words.drop, drop.x + PAD + width + WORD_GAP, drop.y + 1)
}
