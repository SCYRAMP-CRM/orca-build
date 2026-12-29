import type { Card } from '../knowledge-types'
import { LayoutRunner } from './layout-runner'
import type { LayoutAnswer } from './layout-state'
import {
  around,
  centredOn,
  fitted,
  panned,
  reaching,
  sizeCanvas,
  zoomed,
  type Camera,
  type Frame,
  type Inset
} from './tree-camera'
import { readColors, type TreeColors } from './tree-colors'
import { TreeDrag, type Drop } from './tree-drag'
import { listenToGestures } from './tree-gestures'
import { hitAt, nodesOn, placeOf, type Hit } from './tree-hit'
import { TreeMotion } from './tree-motion'
import { paintTree } from './tree-painter'
import type { TreeNode } from './tree-node'
import type { TreeStore } from './tree-store'

export type ViewEvents = {
  press: (node: TreeNode) => void
  toggle: (node: TreeNode) => void
  more: (node: TreeNode) => void
  drop: (card: Card, to: Drop) => void
  /** The camera stands still again: a good moment to fetch ahead. */
  settled: () => void
  empty: () => void
}

/** The canvas: camera, gestures and movement. It knows nodes and places, not the engine and not React. */
export class TreeView {
  private readonly canvas: HTMLCanvasElement
  private readonly store: TreeStore
  private readonly events: ViewEvents
  private readonly runner: LayoutRunner
  private readonly observer: ResizeObserver
  private readonly abort = new AbortController()
  private readonly dropWord: string
  private readonly context: CanvasRenderingContext2D
  private readonly motion = new TreeMotion()
  private readonly drag: TreeDrag
  private readonly frame: Frame = {
    width: 0,
    height: 0,
    inset: { top: 0, right: 0, bottom: 0, left: 0 }
  }
  private colors: TreeColors
  private painting = 0
  private settle = 0
  private hold: string | null = null
  private wanted: { key: string; zoom: number | null } | null = null
  /** The layout with this number, or a later one, is shown from the start instead of where the camera was. */
  private fitFrom: number | null = 1
  private selected: string | null = null
  private path: ReadonlySet<string> = new Set()
  private lit: ReadonlySet<string> = new Set()
  private hover = -1
  private keyboard = false
  /** For the speed test. */
  readonly stats = { drawn: 0, paint: 0, layout: 0 }

  constructor(canvas: HTMLCanvasElement, store: TreeStore, dropWord: string, events: ViewEvents) {
    this.canvas = canvas
    this.store = store
    this.events = events
    this.dropWord = dropWord
    this.context = canvas.getContext('2d', { alpha: false })!
    this.colors = readColors(canvas)
    this.runner = new LayoutRunner(
      () => store.takePatch(),
      (answer, upTo) => this.place(answer, upTo)
    )
    this.drag = new TreeDrag({
      canvas,
      store,
      view: () => ({
        layout: this.motion.layout,
        camera: this.motion.camera,
        width: this.frame.width,
        height: this.frame.height
      }),
      slide: (dx, dy) => {
        const { k, tx, ty } = this.motion.camera
        this.motion.put({ k, tx: tx + dx, ty: ty + dy })
      },
      redraw: () => this.draw(),
      drop: events.drop,
      toggle: events.toggle
    })
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas)
    this.resize()
    listenToGestures(
      {
        canvas,
        hit: (x, y, touch) => hitAt({ store, ...this.shown() }, x, y, touch),
        pan: (dx, dy) => this.pan(dx, dy),
        zoomAt: (x, y, by) => this.zoom(by, { x, y }),
        hover: (handle) => {
          if (handle !== this.hover) {
            this.hover = handle
            this.draw()
          }
        },
        tap: (hit) => this.tap(hit),
        dragging: () => this.drag.active,
        startDrag: (card, key, x, y) => this.drag.start(card, key, x, y)
      },
      this.abort.signal
    )
  }

  close(): void {
    this.runner.close()
    this.observer.disconnect()
    this.abort.abort()
    cancelAnimationFrame(this.painting)
    window.clearTimeout(this.settle)
  }

  // Layout

  /** Asks for new places. `hold` stays where it is on the screen while everything around it moves. */
  relayout(hold: string | null = null): Promise<void> {
    this.hold = hold ?? this.hold
    return this.runner.ask()
  }

  /** The next layout starts with the whole tree in view (another structure, another version). */
  startOver(): void {
    this.fitFrom = this.runner.next
    this.wanted = null
  }

  private place(answer: LayoutAnswer, upTo: number): void {
    this.stats.layout = answer.took
    const held = this.hold ? this.store.get(this.hold) : undefined
    this.hold = null
    if (this.fitFrom !== null && upTo >= this.fitFrom && answer.order.length > 0) {
      this.fitFrom = null
      this.motion.stop()
      this.motion.layout = answer
      this.motion.camera = this.whole(false)
    } else {
      this.motion.show(answer, held?.handle ?? null)
    }
    if (this.wanted) {
      const { key, zoom } = this.wanted
      this.wanted = null
      this.show(key, zoom)
    }
    this.moved()
  }

  // Camera

  private whole(all: boolean): Camera {
    const { layout } = this.motion
    const root = this.store.roots.at(0)
    const rootY = root ? (layout.y[root.handle] ?? Number.NaN) : Number.NaN
    return fitted(this.frame, layout.bounds, Number.isNaN(rootY) ? null : rootY, all)
  }

  private glide(to: Camera): void {
    this.motion.glide(to)
    this.moved()
  }

  fit(): void {
    this.glide(this.whole(true))
  }

  setInset(inset: Inset): void {
    this.frame.inset = inset
  }

  zoom(by: number, at: { x: number; y: number } | null = null): void {
    const { camera, layout } = this.motion
    this.motion.put(zoomed(camera, this.frame, layout.bounds, by, at))
    this.moved()
  }

  pan(dx: number, dy: number): void {
    const { camera, layout } = this.motion
    this.motion.put(panned(camera, this.frame, layout.bounds, dx, dy))
    this.moved()
  }

  private boxOf(key: string): { x: number; y: number; width: number } | null {
    return placeOf(this.motion.layout, this.store.get(key))
  }

  /** Brings a node to the middle, now or as soon as it has a place. */
  show(key: string, zoom: number | null = 1): void {
    const box = this.boxOf(key)
    if (!box) {
      this.wanted = { key, zoom }
      return
    }
    const { k } = this.motion.camera
    this.glide(centredOn(this.frame, box.x + box.width / 2, box.y, Math.max(k, zoom ?? k)))
  }

  /** As `show`, but moves only when the node is not comfortably on the screen. */
  reach(key: string): void {
    const box = this.boxOf(key)
    if (!box) {
      this.wanted = { key, zoom: null }
      return
    }
    const to = reaching(this.motion.camera, this.frame, box)
    if (to) {
      this.glide(to)
    }
  }

  /** All of these in view: the nodes an answer used. */
  showAll(keys: readonly string[]): void {
    const to = around(
      this.frame,
      keys.map((key) => this.boxOf(key)).filter((box) => box !== null)
    )
    if (to) {
      this.glide(to)
    }
  }

  // Look

  setChosen(selected: string | null, path: ReadonlySet<string>, lit: ReadonlySet<string>): void {
    this.selected = selected
    this.path = path
    this.lit = lit
    this.draw()
  }

  setKeyboard(on: boolean): void {
    if (on !== this.keyboard) {
      this.keyboard = on
      this.draw()
    }
  }

  recolor(): void {
    this.colors = readColors(this.canvas)
    this.draw()
  }

  /** The nodes on the screen, for fetching ahead. */
  onScreen(): TreeNode[] {
    return nodesOn({ store: this.store, ...this.shown() }, this.frame.width, this.frame.height)
  }

  /** Where a node is on the screen now, or null. */
  whereIs(key: string): { x: number; y: number; right: number; k: number } | null {
    const node = this.store.get(key)
    const x = node ? this.motion.x(node.handle) : Number.NaN
    if (!node || Number.isNaN(x)) {
      return null
    }
    const { k, tx, ty } = this.motion.camera
    const box = this.canvas.getBoundingClientRect()
    return {
      x: box.left + (x + Math.min(node.width, 40) / 2) * k + tx,
      y: box.top + this.motion.y(node.handle) * k + ty,
      right: box.left + (x + node.width) * k + tx,
      k
    }
  }

  /** Carries a name that was taken from the list "Not placed yet". */
  carry(card: Card, clientX: number, clientY: number): void {
    this.drag.start(card, null, clientX, clientY)
  }

  private tap(hit: Hit | null): void {
    const { events } = this
    if (!hit) {
      events.empty()
      return
    }
    const does =
      hit.node.kind === 'more' ? events.more : hit.part === 'fold' ? events.toggle : events.press
    does(hit.node)
  }

  // Drawing

  private shown(): Pick<TreeMotion, 'layout' | 'camera' | 'x' | 'y'> {
    const { layout, camera, x, y } = this.motion
    return { layout, camera, x, y }
  }

  private moved(): void {
    this.draw()
    window.clearTimeout(this.settle)
    this.settle = window.setTimeout(() => this.events.settled(), 120)
  }

  private resize(): void {
    if (sizeCanvas(this.canvas, this.frame)) {
      this.paint()
    }
  }

  draw(): void {
    if (this.painting === 0) {
      this.painting = requestAnimationFrame(() => {
        this.painting = 0
        this.paint()
      })
    }
  }

  private paint(): void {
    const { width, height } = this.frame
    if (width === 0) {
      return
    }
    const now = performance.now()
    this.motion.step(now)
    this.drag.goOn()
    this.stats.drawn = paintTree(this.context, this.canvas.width / width, {
      store: this.store,
      ...this.shown(),
      width,
      height,
      colors: this.colors,
      selected: this.selected,
      hover: this.hover,
      path: this.path,
      lit: this.lit,
      dragging: this.drag.key,
      drop: this.drag.at,
      keyboard: this.keyboard,
      words: { drop: this.dropWord }
    })
    this.stats.paint = performance.now() - now
    if (this.motion.moving) {
      this.draw()
    }
  }
}
