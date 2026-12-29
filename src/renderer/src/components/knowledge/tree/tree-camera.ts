import { NODE_H } from './tree-layout'

export type Camera = { k: number; tx: number; ty: number }
export type Inset = { top: number; right: number; bottom: number; left: number }
/** The canvas, and what of it is covered by the bar and the panel. */
export type Frame = { width: number; height: number; inset: Inset }
export type Bounds = readonly [left: number, top: number, right: number, bottom: number]
type Area = { left: number; top: number; width: number; height: number }

const MIN_ZOOM = 0.004
const MAX_ZOOM = 2.5
const HALF = NODE_H / 2

function freeArea({ width, height, inset }: Frame): Area {
  return {
    left: inset.left,
    top: inset.top,
    width: Math.max(60, width - inset.left - inset.right),
    height: Math.max(60, height - inset.top - inset.bottom)
  }
}

/** Everything in view when that can still be read, else the start of the tree at a readable size. */
export function fitted(frame: Frame, bounds: Bounds, rootY: number | null, whole: boolean): Camera {
  const [x0, y0, x1, y1] = bounds
  const free = freeArea(frame)
  const pad = Math.min(48, free.width * 0.04)
  const wide = Math.max(1, x1 - x0)
  const high = Math.max(1, y1 - y0)
  const all = Math.min((free.width - 2 * pad) / wide, (free.height - 2 * pad) / high)
  const k = Math.max(whole ? MIN_ZOOM : 0.68, Math.min(1.15, all))
  const middle = all < k && rootY !== null ? rootY : (y0 + y1) / 2
  const tx =
    wide * k <= free.width - 2 * pad
      ? free.left + free.width / 2 - ((x0 + x1) / 2) * k
      : free.left + pad - x0 * k
  return { k, tx, ty: free.top + free.height / 2 - middle * k }
}

/** Zooms around a point of the screen, or around the middle of what is free. */
export function zoomed(
  camera: Camera,
  frame: Frame,
  bounds: Bounds,
  by: number,
  at: { x: number; y: number } | null
): Camera {
  const free = freeArea(frame)
  const px = at?.x ?? free.left + free.width / 2
  const py = at?.y ?? free.top + free.height / 2
  // Far enough out to see the whole tree, never further: the tree cannot get lost as a dot.
  const [, y0, , y1] = bounds
  const least = Math.max(MIN_ZOOM, Math.min(0.5, (0.6 * free.height) / Math.max(1, y1 - y0)))
  const k = Math.min(MAX_ZOOM, Math.max(least, camera.k * by))
  return {
    k,
    tx: px - ((px - camera.tx) * k) / camera.k,
    ty: py - ((py - camera.ty) * k) / camera.k
  }
}

export function panned(
  { k, tx, ty }: Camera,
  { width, height }: Frame,
  [x0, y0, x1, y1]: Bounds,
  dx: number,
  dy: number
): Camera {
  // A corner of the tree always stays on the screen.
  const keep = 60
  return {
    k,
    tx: Math.min(width - keep - x0 * k, Math.max(keep - x1 * k, tx + dx)),
    ty: Math.min(height - keep - y0 * k, Math.max(keep - y1 * k, ty + dy))
  }
}

export function centredOn(frame: Frame, x: number, y: number, k: number): Camera {
  const free = freeArea(frame)
  return { k, tx: free.left + free.width / 2 - x * k, ty: free.top + free.height / 2 - y * k }
}

/** The smallest move that brings a box comfortably on the screen; null when it is there. */
export function reaching(
  { k, tx, ty }: Camera,
  frame: Frame,
  box: { x: number; y: number; width: number }
): Camera | null {
  const free = freeArea(frame)
  const left = box.x * k + tx
  const right = left + box.width * k
  const middle = box.y * k + ty
  const pad = 24
  let dx = 0
  let dy = 0
  if (left < free.left + pad) {
    dx = free.left + pad - left
  } else if (right > free.left + free.width - pad) {
    dx = Math.max(free.left + free.width - pad - right, free.left + pad - left)
  }
  if (middle < free.top + pad) {
    dy = free.top + pad * 2 - middle
  } else if (middle > free.top + free.height - pad) {
    dy = free.top + free.height - pad * 2 - middle
  }
  return dx === 0 && dy === 0 ? null : { k, tx: tx + dx, ty: ty + dy }
}

/** All of these boxes in view, at a size that can be read. */
export function around(
  frame: Frame,
  boxes: readonly { x: number; y: number; width: number }[]
): Camera | null {
  if (boxes.length === 0) {
    return null
  }
  const free = freeArea(frame)
  const x0 = Math.min(...boxes.map((box) => box.x))
  const x1 = Math.max(...boxes.map((box) => box.x + box.width))
  const y0 = Math.min(...boxes.map((box) => box.y)) - HALF
  const y1 = Math.max(...boxes.map((box) => box.y)) + HALF
  const k = Math.max(
    0.55,
    Math.min(1.1, (free.width - 48) / (x1 - x0 + 1), (free.height - 48) / (y1 - y0 + 1))
  )
  return centredOn(frame, (x0 + x1) / 2, (y0 + y1) / 2, k)
}

/** Gives the canvas as many points as the screen has; false while the page has no size. */
export function sizeCanvas(canvas: HTMLCanvasElement, frame: Frame): boolean {
  const { clientWidth, clientHeight } = canvas
  if (clientWidth === 0 || clientHeight === 0) {
    return false
  }
  const ratio = window.devicePixelRatio || 1
  frame.width = clientWidth
  frame.height = clientHeight
  canvas.width = Math.round(clientWidth * ratio)
  canvas.height = Math.round(clientHeight * ratio)
  return true
}
