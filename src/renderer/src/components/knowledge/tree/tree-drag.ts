import type { Card } from '../knowledge-types'
import type { LayoutAnswer } from './layout-state'
import type { Camera } from './tree-camera'
import { NODE_H, ROW } from './tree-layout'
import type { TreeNode } from './tree-node'
import type { TreeStore } from './tree-store'

export type Drop = { parent: string | null; after: string | null | undefined }
/** Where the carried name is drawn, and the line to the node it would hang below. */
export type DropAt = { x: number; y: number; name: string; from: { x: number; y: number } | null }
type Carried = {
  card: Card
  key: string | null
  x: number
  y: number
  at: DropAt | null
  to: Drop | null
  waitingOn: string | null
  since: number
}
type DragHost = {
  canvas: HTMLCanvasElement
  store: TreeStore
  view: () => { layout: LayoutAnswer; camera: Camera; width: number; height: number }
  slide: (dx: number, dy: number) => void
  redraw: () => void
  drop: (card: Card, to: Drop) => void
  toggle: (node: TreeNode) => void
}

const HALF = NODE_H / 2
const OPEN_WHILE_DRAGGING_MS = 650

/** Carrying a node to another place. */
export class TreeDrag {
  private carried: Carried | null = null
  private readonly host: DragHost

  constructor(host: DragHost) {
    this.host = host
  }

  get key(): string | null {
    return this.carried?.key ?? null
  }

  get at(): DropAt | null {
    return this.carried?.at ?? null
  }

  get active(): boolean {
    return this.carried !== null
  }

  /** Starts carrying a node; also used for a name dragged in from the list "Not placed yet". */
  start(card: Card, key: string | null, clientX: number, clientY: number): void {
    const { canvas } = this.host
    const box = canvas.getBoundingClientRect()
    this.carried = {
      card,
      key,
      x: clientX - box.left,
      y: clientY - box.top,
      at: null,
      to: null,
      waitingOn: null,
      since: 0
    }
    const over = new AbortController()
    const { signal } = over
    const end = (put: boolean): void => {
      over.abort()
      const drag = this.carried
      this.carried = null
      canvas.style.cursor = ''
      this.host.redraw()
      if (put && drag?.to) {
        this.host.drop(drag.card, drag.to)
      }
    }
    window.addEventListener(
      'pointermove',
      (event) => {
        if (this.carried) {
          this.carried.x = event.clientX - box.left
          this.carried.y = event.clientY - box.top
          this.aim()
        }
      },
      { signal }
    )
    window.addEventListener('pointerup', () => end(true), { signal })
    window.addEventListener('pointercancel', () => end(false), { signal })
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          end(false)
        }
      },
      { signal, capture: true }
    )
    canvas.style.cursor = 'grabbing'
    this.aim()
  }

  private carries(node: TreeNode): boolean {
    for (let at: TreeNode | null = node; at; at = at.parent) {
      if (at.key === this.carried?.key) {
        return true
      }
    }
    return false
  }

  /** Where the carried node would go: on a node = below it; between two nodes = in that gap. */
  private aim(): void {
    const drag = this.carried
    if (!drag) {
      return
    }
    drag.at = null
    drag.to = null
    const { layout, camera, width, height } = this.host.view()
    const { store } = this.host
    const world = (px: number, py: number): { x: number; y: number } => ({
      x: (px - camera.tx) / camera.k,
      y: (py - camera.ty) / camera.k
    })
    const inside = drag.x >= 0 && drag.y >= 0 && drag.x <= width && drag.y <= height
    const at = world(drag.x + 18, drag.y + 34 + HALF * camera.k)
    let over: TreeNode | null = null
    if (inside) {
      const { x, y } = world(drag.x, drag.y)
      let near = ROW * 0.9
      let gap: TreeNode | null = null
      for (const handle of layout.order) {
        const node = store.byHandle[handle]
        if (!node || node.kind !== 'node' || this.carries(node)) {
          continue
        }
        const left = layout.x[handle]
        const dy = y - layout.y[handle]
        if (x < left - 20 || x > left + node.width + 70 || Math.abs(dy) > ROW) {
          continue
        }
        if (Math.abs(dy) <= HALF * 0.7) {
          over = node
          gap = null
          break
        }
        if (dy > 0 && dy < near) {
          near = dy
          gap = node
        }
      }
      if (over && over.card.right !== 'view') {
        drag.to = { parent: over.card.id, after: undefined }
      } else if (gap && gap.parent?.card.right !== 'view') {
        drag.to = { parent: gap.parent?.card.id ?? null, after: gap.card.id }
      } else if (store.roots.length === 0) {
        drag.to = { parent: null, after: undefined }
      }
      const from = over ?? (gap ? gap.parent : null)
      drag.at = {
        ...at,
        name: drag.card.name,
        from:
          drag.to && from
            ? {
                x: layout.x[from.handle] + from.width,
                y: layout.y[from.handle]
              }
            : null
      }
    }
    const closed = over && !over.open && over.card.children > 0 ? over.key : null
    if (closed !== drag.waitingOn) {
      drag.waitingOn = closed
      drag.since = performance.now()
    }
    this.host.redraw()
  }

  /** Near an edge the tree slides; resting on a closed branch opens it. */
  goOn(): void {
    const drag = this.carried
    if (!drag) {
      return
    }
    const { width, height } = this.host.view()
    const EDGE = 44
    const push = (at: number, size: number): number =>
      at < 0 || at > size
        ? 0
        : at < EDGE
          ? (EDGE - at) / 4
          : at > size - EDGE
            ? (size - EDGE - at) / 4
            : 0
    const dx = push(drag.x, width)
    const dy = push(drag.y, height)
    if (dx !== 0 || dy !== 0) {
      this.host.slide(dx, dy)
      this.aim()
    }
    if (drag.waitingOn) {
      if (performance.now() - drag.since > OPEN_WHILE_DRAGGING_MS) {
        const node = this.host.store.get(drag.waitingOn)
        drag.waitingOn = null
        if (node) {
          this.host.toggle(node)
        }
      } else {
        this.host.redraw()
      }
    }
  }
}
