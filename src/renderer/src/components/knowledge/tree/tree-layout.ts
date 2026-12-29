/**
 * Places every node that is open, left to right with straight lines. Plain numbers in, plain numbers out, so the same
 * code runs in the worker and in tests. A node is a whole number (its handle); kids[h] are the handles below it, or
 * nothing when the branch is closed.
 *
 * Ordinary children stand in the next column; a column is as wide as its widest node, so names never overlap. Steps
 * run to the right on one line, and the tree of each step hangs below it with columns of its own.
 */
export const ROW = 44
export const NODE_H = 28
export const COLUMN = 170
export const COLUMN_GAP = 64
export const STEP_GAP = 46
export const STEP_INDENT = 28
export const STEP_DROP = 52

export const STEP = 1

export type LayoutInput = {
  roots: Int32Array
  /** Children of the open nodes only. */
  kids: ReadonlyMap<number, Int32Array>
  /** By handle. */
  width: Float32Array
  /** By handle: STEP marks a step. */
  flags: Uint8Array
}

/** `band`: nodes of one column in order from top to bottom, so what is on the screen is found without looking at all. */
export type LayoutResult = {
  /** By handle; NaN = not shown. */
  x: Float32Array
  y: Float32Array
  parent: Int32Array
  /** Handles, band after band. */
  order: Int32Array
  /** Start of each band in `order`, and the end. */
  bands: Int32Array
  bounds: [number, number, number, number]
}

export function layoutTree(input: LayoutInput): LayoutResult {
  const { roots, kids, width, flags } = input
  const x = new Float32Array(width.length).fill(Number.NaN)
  const y = new Float32Array(width.length).fill(Number.NaN)
  const parent = new Int32Array(width.length).fill(-1)
  const bands: number[][] = []
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]

  /** Lays out `tops` and everything below as columns from `x0`, with rows from `y0`; answers the right and lower edge. */
  function block(tops: Int32Array, x0: number, y0: number): [number, number] {
    const columns: number[][] = []
    const widest: number[] = []
    const stepRows: { of: number; depth: number }[] = []
    let cursor = y0
    let right = x0
    const stackNode: number[] = []
    const stackAt: number[] = []
    const stackKids: (Int32Array | undefined)[] = []

    // Steps need their column's place, which is known only once every column is measured; so their height is worked out
    // first with a trial at 0 and they are placed afterwards.
    function enter(handle: number): void {
      const depth = stackNode.length
      ;(columns[depth] ??= []).push(handle)
      const below = kids.get(handle)
      const steps = below !== undefined && below.length > 0 && (flags[below[0]] & STEP) !== 0
      if (below !== undefined && below.length > 0) {
        widest[depth] = Math.max(widest[depth] ?? 0, width[handle])
      }
      if (steps) {
        y[handle] = cursor + ROW / 2
        stepRows.push({ of: handle, depth })
        cursor += stepsHeight(below)
        stackKids.push(undefined)
      } else {
        stackKids.push(below !== undefined && below.length > 0 ? below : undefined)
      }
      stackNode.push(handle)
      stackAt.push(0)
      if (!steps && (below === undefined || below.length === 0)) {
        y[handle] = cursor + ROW / 2
        cursor += ROW
      }
    }

    for (let t = 0; t < tops.length; t++) {
      enter(tops[t])
      while (stackNode.length > 0) {
        const top = stackNode.length - 1
        const below = stackKids[top]
        if (below !== undefined && stackAt[top] < below.length) {
          const child = below[stackAt[top]++]
          parent[child] = stackNode[top]
          enter(child)
          continue
        }
        if (below !== undefined) {
          y[stackNode[top]] = (y[below[0]] + y[below.at(-1)!]) / 2
        }
        stackNode.pop()
        stackAt.pop()
        stackKids.pop()
      }
    }

    const columnX: number[] = [x0]
    for (let depth = 0; depth < columns.length; depth++) {
      columnX[depth + 1] = columnX[depth] + Math.max(COLUMN, (widest[depth] ?? 0) + COLUMN_GAP)
      for (const handle of columns[depth]) {
        x[handle] = columnX[depth]
        right = Math.max(right, columnX[depth] + width[handle])
      }
      bands.push(columns[depth])
    }
    for (const { of, depth } of stepRows) {
      right = Math.max(right, stepRow(of, columnX[depth] + width[of] + STEP_GAP))
    }
    return [right, cursor]
  }

  function stepsHeight(steps: Int32Array): number {
    let lowest = ROW
    for (const step of steps) {
      const below = kids.get(step)
      if (below !== undefined && below.length > 0) {
        lowest = Math.max(lowest, STEP_DROP + blockHeight(below))
      }
    }
    return lowest
  }

  function blockHeight(tops: Int32Array): number {
    let height = 0
    const stack = [...tops]
    while (stack.length > 0) {
      const handle = stack.pop()!
      const below = kids.get(handle)
      if (below === undefined || below.length === 0) {
        height += ROW
      } else if ((flags[below[0]] & STEP) !== 0) {
        height += stepsHeight(below)
      } else {
        for (const child of below) {
          stack.push(child)
        }
      }
    }
    return height
  }

  function stepRow(of: number, x0: number): number {
    const steps = kids.get(of)!
    const rowY = y[of]
    const row: number[] = []
    let at = x0
    // Parents before children: the drawing walks the bands in this order.
    bands.push(row)
    for (const step of steps) {
      parent[step] = of
      x[step] = at
      y[step] = rowY
      row.push(step)
      let right = at + width[step]
      const below = kids.get(step)
      if (below !== undefined && below.length > 0) {
        for (const child of below) {
          parent[child] = step
        }
        right = Math.max(right, block(below, at + STEP_INDENT, rowY - ROW / 2 + STEP_DROP)[0])
      }
      at = right + STEP_GAP
    }
    return at - STEP_GAP
  }

  if (roots.length > 0) {
    block(roots, 0, 0)
  }
  let total = 0
  for (const band of bands) {
    total += band.length
  }
  const order = new Int32Array(total)
  const starts = new Int32Array(bands.length + 1)
  let at = 0
  for (let b = 0; b < bands.length; b++) {
    starts[b] = at
    for (const handle of bands[b]) {
      order[at++] = handle
      bounds[0] = Math.min(bounds[0], x[handle])
      bounds[1] = Math.min(bounds[1], y[handle] - NODE_H / 2)
      bounds[2] = Math.max(bounds[2], x[handle] + width[handle])
      bounds[3] = Math.max(bounds[3], y[handle] + NODE_H / 2)
    }
  }
  starts[bands.length] = at
  return { x, y, parent, order, bands: starts, bounds }
}
