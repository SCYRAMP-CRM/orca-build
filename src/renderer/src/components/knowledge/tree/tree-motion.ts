import type { LayoutAnswer } from './layout-state'
import type { Camera } from './tree-camera'

const EMPTY: LayoutAnswer = {
  id: 0,
  took: 0,
  x: new Float32Array(0),
  y: new Float32Array(0),
  parent: new Int32Array(0),
  order: new Int32Array(0),
  bands: new Int32Array(1),
  bounds: [0, 0, 0, 0]
}
const OPEN_MS = 170
const GLIDE_MS = 260
/** With more nodes than this a new layout is shown at once. */
const MOST_MOVED = 20_000
const ease = (t: number): number => 1 - (1 - t) ** 3

type Run = {
  start: number
  length: number
  fromX: Float32Array | null
  fromY: Float32Array | null
  camera: { from: Camera; to: Camera } | null
}

export const isStill = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches

/** Where everything stands at this moment: the layout, the way from the one before, and the camera. */
export class TreeMotion {
  layout: LayoutAnswer = EMPTY
  camera: Camera = { k: 1, tx: 40, ty: 40 }
  private run: Run | null = null
  private progress = 1

  get moving(): boolean {
    return this.run !== null
  }

  readonly x = (handle: number): number =>
    this.between(this.layout.x[handle], this.run?.fromX, handle)
  readonly y = (handle: number): number =>
    this.between(this.layout.y[handle], this.run?.fromY, handle)

  private between(
    to: number | undefined,
    starts: Float32Array | null | undefined,
    handle: number
  ): number {
    const from = starts?.[handle]
    if (to === undefined) {
      return Number.NaN
    }
    return from === undefined || Number.isNaN(from) ? to : from + (to - from) * this.progress
  }

  /** Takes a new layout. `held` keeps its place on the screen while everything around it moves. */
  show(answer: LayoutAnswer, held: number | null): void {
    const now = performance.now()
    const { camera, run } = this
    const gliding = run?.camera && now - run.start < run.length ? run : null
    const starts =
      !isStill() && this.layout.order.length > 0 && answer.order.length <= MOST_MOVED
        ? this.startPlaces(answer)
        : null
    let to: Camera | null = null
    if (held !== null) {
      const dx = this.x(held) - answer.x[held]
      const dy = this.y(held) - answer.y[held]
      if (!Number.isNaN(dx) && !Number.isNaN(dy)) {
        to = { k: camera.k, tx: camera.tx + dx * camera.k, ty: camera.ty + dy * camera.k }
      }
    }
    this.layout = answer
    if (gliding && !to) {
      // On its way to a node: it goes on to where it was going.
      this.run = { ...gliding, fromX: null, fromY: null }
    } else if (starts) {
      this.run = {
        start: now,
        length: OPEN_MS,
        ...starts,
        camera: to ? { from: { ...camera }, to } : null
      }
    } else {
      this.run = null
      this.camera = to ?? camera
    }
  }

  private startPlaces(answer: LayoutAnswer): { fromX: Float32Array; fromY: Float32Array } {
    const fromX = new Float32Array(answer.x.length).fill(Number.NaN)
    const fromY = new Float32Array(answer.x.length).fill(Number.NaN)
    for (const handle of answer.order) {
      let x = this.x(handle)
      let y = this.y(handle)
      if (Number.isNaN(x)) {
        // A new node comes out of the one above it.
        const above = answer.parent[handle]
        x = above >= 0 ? fromX[above] : answer.x[handle]
        y = above >= 0 ? fromY[above] : answer.y[handle]
      }
      fromX[handle] = x
      fromY[handle] = y
    }
    return { fromX, fromY }
  }

  /** The camera jumps, and a glide it was on ends; nodes on their way go on. */
  put(camera: Camera): void {
    this.camera = camera
    if (this.run) {
      this.run.camera = null
    }
  }

  glide(to: Camera): void {
    if (isStill()) {
      this.camera = to
      this.run = null
      return
    }
    this.run = {
      start: performance.now(),
      length: GLIDE_MS,
      fromX: this.run?.fromX ?? null,
      fromY: this.run?.fromY ?? null,
      camera: { from: { ...this.camera }, to }
    }
  }

  stop(): void {
    this.run = null
  }

  /** Moves everything to where it is at this time. */
  step(now: number): void {
    const { run } = this
    if (!run) {
      this.progress = 1
      return
    }
    const t = Math.min(1, (now - run.start) / run.length)
    this.progress = ease(t)
    if (run.camera) {
      const { from, to } = run.camera
      const at = (a: number, b: number): number => a + (b - a) * this.progress
      this.camera = { k: at(from.k, to.k), tx: at(from.tx, to.tx), ty: at(from.ty, to.ty) }
    }
    if (t >= 1) {
      this.run = null
      this.progress = 1
    }
  }
}
