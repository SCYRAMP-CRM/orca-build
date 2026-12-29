import { layoutTree, type LayoutResult } from './tree-layout'

/** What changed since the last message: only that crosses to the worker, never the whole tree. */
export type LayoutPatch = {
  id: number
  size: number
  roots: Int32Array | null
  handles: Int32Array
  widths: Float32Array
  flags: Uint8Array
  /** handle, how many, children ... ; how many = 0 closes the branch. */
  kids: Int32Array
}
export type LayoutAnswer = LayoutResult & { id: number; took: number }

/** The worker's own copy of the open tree. */
export class LayoutState {
  private roots: Int32Array = new Int32Array(0)
  private width = new Float32Array(0)
  private flags = new Uint8Array(0)
  private readonly kids = new Map<number, Int32Array>()

  apply(patch: LayoutPatch): LayoutAnswer {
    const started = performance.now()
    if (patch.size > this.width.length) {
      const room = Math.max(patch.size, Math.ceil(this.width.length * 1.5), 256)
      const width = new Float32Array(room)
      width.set(this.width)
      const flags = new Uint8Array(room)
      flags.set(this.flags)
      this.width = width
      this.flags = flags
    }
    for (let i = 0; i < patch.handles.length; i++) {
      this.width[patch.handles[i]] = patch.widths[i]
      this.flags[patch.handles[i]] = patch.flags[i]
    }
    for (let i = 0; i < patch.kids.length;) {
      const handle = patch.kids[i]
      const count = patch.kids[i + 1]
      if (count === 0) {
        this.kids.delete(handle)
      } else {
        this.kids.set(handle, patch.kids.slice(i + 2, i + 2 + count))
      }
      i += 2 + count
    }
    if (patch.roots !== null) {
      this.roots = patch.roots
    }
    const result = layoutTree({
      roots: this.roots,
      kids: this.kids,
      width: this.width,
      flags: this.flags
    })
    return { ...result, id: patch.id, took: performance.now() - started }
  }
}
