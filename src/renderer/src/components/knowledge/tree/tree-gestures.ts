import type { Card } from '../knowledge-types'
import type { Hit } from './tree-hit'
import type { TreeNode } from './tree-node'

type GestureHost = {
  canvas: HTMLCanvasElement
  hit: (x: number, y: number, touch: boolean) => Hit | null
  pan: (dx: number, dy: number) => void
  zoomAt: (x: number, y: number, by: number) => void
  hover: (handle: number) => void
  tap: (hit: Hit | null) => void
  dragging: () => boolean
  startDrag: (card: Card, key: string, clientX: number, clientY: number) => void
}

const LONG_PRESS_MS = 380

const mayMove = (node: TreeNode): boolean => node.kind === 'node' && node.card.right !== 'view'

/** Mouse, wheel, pen and fingers. */
export function listenToGestures(host: GestureHost, signal: AbortSignal): void {
  const { canvas } = host
  const fingers = new Map<number, { x: number; y: number }>()
  let press: { x: number; y: number; moved: boolean; timer: number; hit: Hit | null } | null = null
  let glide: { vx: number; vy: number; at: number } | null = null
  const place = (event: PointerEvent | WheelEvent): { x: number; y: number } => {
    const box = canvas.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  const letGo = (): void => {
    if (press) {
      window.clearTimeout(press.timer)
      press = null
    }
  }
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      const { x, y } = place(event)
      const lines = event.deltaMode === 1 ? 24 : 1
      if (event.shiftKey) {
        host.pan(-(event.deltaX || event.deltaY) * lines, 0)
        return
      }
      const speed = event.ctrlKey ? 0.01 : 0.0015
      host.zoomAt(x, y, Math.exp(-event.deltaY * lines * speed))
      if (event.deltaX !== 0) {
        host.pan(-event.deltaX * lines, 0)
      }
    },
    { signal, passive: false }
  )
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType === 'mouse' && event.button > 1) {
        return
      }
      const at = place(event)
      const touch = event.pointerType === 'touch'
      glide = null
      fingers.set(event.pointerId, at)
      canvas.setPointerCapture(event.pointerId)
      letGo()
      if (fingers.size > 1) {
        return
      }
      const hit = host.hit(at.x, at.y, touch)
      press = { ...at, moved: false, timer: 0, hit }
      if (touch && hit && mayMove(hit.node)) {
        press.timer = window.setTimeout(() => {
          navigator.vibrate?.(12)
          fingers.clear()
          canvas.releasePointerCapture(event.pointerId)
          press = null
          host.startDrag(hit.node.card, hit.node.key, event.clientX, event.clientY)
        }, LONG_PRESS_MS)
      }
    },
    { signal }
  )
  canvas.addEventListener(
    'pointermove',
    (event) => {
      const at = place(event)
      const before = fingers.get(event.pointerId)
      if (!before) {
        if (event.pointerType !== 'touch' && !host.dragging()) {
          const hit = host.hit(at.x, at.y, false)
          canvas.style.cursor = hit ? 'pointer' : 'grab'
          host.hover(hit?.node.handle ?? -1)
        }
        return
      }
      if (fingers.size === 2) {
        const other = [...fingers].find(([id]) => id !== event.pointerId)![1]
        const was = Math.hypot(before.x - other.x, before.y - other.y)
        const is = Math.hypot(at.x - other.x, at.y - other.y)
        host.pan((at.x - before.x) / 2, (at.y - before.y) / 2)
        host.zoomAt((at.x + other.x) / 2, (at.y + other.y) / 2, is / Math.max(1, was))
        fingers.set(event.pointerId, at)
        return
      }
      if (
        press &&
        !press.moved &&
        Math.hypot(at.x - press.x, at.y - press.y) < (event.pointerType === 'mouse' ? 4 : 9)
      ) {
        return
      }
      if (press && !press.moved) {
        press.moved = true
        window.clearTimeout(press.timer)
        if (event.pointerType !== 'touch' && press.hit && mayMove(press.hit.node)) {
          const { node } = press.hit
          press = null
          fingers.clear()
          canvas.releasePointerCapture(event.pointerId)
          host.startDrag(node.card, node.key, event.clientX, event.clientY)
          return
        }
      }
      const now = performance.now()
      glide = {
        vx: (at.x - before.x) / Math.max(1, now - (glide?.at ?? now - 16)),
        vy: (at.y - before.y) / Math.max(1, now - (glide?.at ?? now - 16)),
        at: now
      }
      host.pan(at.x - before.x, at.y - before.y)
      fingers.set(event.pointerId, at)
    },
    { signal }
  )
  const up = (event: PointerEvent): void => {
    fingers.delete(event.pointerId)
    const done = press
    letGo()
    if (event.type === 'pointercancel' || !done) {
      return
    }
    if (done.moved) {
      if (event.pointerType === 'touch' && glide && performance.now() - glide.at < 40) {
        throwOn(host, glide.vx, glide.vy, () => glide !== null && fingers.size === 0)
      }
      return
    }
    host.tap(done.hit)
  }
  canvas.addEventListener('pointerup', up, { signal })
  canvas.addEventListener('pointercancel', up, { signal })
  canvas.addEventListener('pointerleave', () => host.hover(-1), { signal })
  canvas.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
}

/** The tree runs on a little after a flick, and slows down. */
function throwOn(host: GestureHost, vx: number, vy: number, goesOn: () => boolean): void {
  let last = performance.now()
  const step = (): void => {
    const now = performance.now()
    const time = Math.min(40, now - last)
    last = now
    if (!goesOn() || Math.hypot(vx, vy) < 0.03) {
      return
    }
    host.pan(vx * time, vy * time)
    const slow = 0.995 ** time
    vx *= slow
    vy *= slow
    requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
