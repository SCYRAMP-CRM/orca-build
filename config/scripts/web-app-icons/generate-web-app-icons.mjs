// Makes the installed web app's icons from Orca's own app icon (resources/build/icon.png, 1024 px, the black one):
//   icon-192.png, icon-512.png            the icon as it is (rounded square, transparent corners)
//   icon-maskable-512.png                 full-bleed square; the mark stays inside the central 80 % circle the system may keep
//   apple-touch-icon-180.png              full-bleed, no transparency (iOS rounds the corners itself)
// Run from the repository root: node config/scripts/web-app-icons/generate-web-app-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { PNG } = require('pngjs')
const root = resolve(import.meta.dirname, '..', '..', '..')
const source = PNG.sync.read(readFileSync(join(root, 'resources', 'build', 'icon.png')))
const outDir = join(root, 'src', 'renderer', 'assets', 'web-app')
mkdirSync(outDir, { recursive: true })
const S = source.width // 1024

const at = (png, x, y) => (y * png.width + x) * 4

/** The rounded square's own box: where the icon is opaque. */
function opaqueBox(png) {
  let x0 = png.width
  let y0 = png.height
  let x1 = 0
  let y1 = 0
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      if (png.data[at(png, x, y) + 3] > 250) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    }
  }
  return { x0, y0, x1, y1 }
}

/** Area-average resize of a square region (every source pixel counts by the share of it that lands in the target pixel). */
function resample(png, box, size) {
  const out = new PNG({ width: size, height: size })
  const side = box.x1 - box.x0 + 1
  const scale = side / size
  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let weight = 0
      const sx0 = box.x0 + tx * scale
      const sy0 = box.y0 + ty * scale
      for (let sy = Math.floor(sy0); sy < Math.ceil(sy0 + scale); sy++) {
        for (let sx = Math.floor(sx0); sx < Math.ceil(sx0 + scale); sx++) {
          const w =
            (Math.min(sx + 1, sx0 + scale) - Math.max(sx, sx0)) *
            (Math.min(sy + 1, sy0 + scale) - Math.max(sy, sy0))
          const i = at(png, sx, sy)
          const alpha = png.data[i + 3] / 255
          r += png.data[i] * alpha * w
          g += png.data[i + 1] * alpha * w
          b += png.data[i + 2] * alpha * w
          a += alpha * w
          weight += w
        }
      }
      const o = at(out, tx, ty)
      out.data[o] = a ? Math.round(r / a) : 0
      out.data[o + 1] = a ? Math.round(g / a) : 0
      out.data[o + 2] = a ? Math.round(b / a) : 0
      out.data[o + 3] = Math.round((a / weight) * 255)
    }
  }
  return out
}

// The icon's background is a vertical gradient; read it down a column the mark does not cross, and bridge the rows the mark's
// left foot covers there.
const GRADIENT_X = 300
const rowColor = Array.from({ length: S })
for (let y = 0; y < S; y++) {
  const i = at(source, GRADIENT_X, y)
  rowColor[y] = [source.data[i], source.data[i + 1], source.data[i + 2]]
}
const bridge = (from, to) => {
  for (let y = from + 1; y < to; y++) {
    const t = (y - from) / (to - from)
    rowColor[y] = rowColor[from].map((v, k) => Math.round(v + (rowColor[to][k] - v) * t))
  }
}
bridge(585, 705)
const topRow = 150
const bottomRow = 880

/** A full-bleed square: the gradient everywhere, the mark (a box around it, feathered at its edge) on top. */
function fullBleed() {
  const png = new PNG({ width: S, height: S })
  for (let y = 0; y < S; y++) {
    const color = rowColor[Math.min(bottomRow, Math.max(topRow, y))]
    for (let x = 0; x < S; x++) {
      const o = at(png, x, y)
      png.data[o] = color[0]
      png.data[o + 1] = color[1]
      png.data[o + 2] = color[2]
      png.data[o + 3] = 255
    }
  }
  // The mark is drawn 8 % smaller, around the centre, so its tips stay inside the circle a round mask keeps.
  const box = { x0: 126, x1: 898, y0: 255, y1: 765 }
  const shrink = 0.92
  const feather = 14
  const c = S / 2
  const sample = (fx, fy, k) => {
    const x = Math.floor(fx)
    const y = Math.floor(fy)
    const dx = fx - x
    const dy = fy - y
    const v = (px, py) => source.data[at(source, px, py) + k]
    return (
      v(x, y) * (1 - dx) * (1 - dy) +
      v(x + 1, y) * dx * (1 - dy) +
      v(x, y + 1) * (1 - dx) * dy +
      v(x + 1, y + 1) * dx * dy
    )
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const sx = c + (x - c) / shrink
      const sy = c + (y - c) / shrink
      const edge = Math.min(sx - box.x0, box.x1 - sx, sy - box.y0, box.y1 - sy)
      if (edge <= 0) {
        continue
      }
      const w = Math.min(1, edge / feather)
      const o = at(png, x, y)
      for (let k = 0; k < 3; k++) {
        png.data[o + k] = Math.round(png.data[o + k] * (1 - w) + sample(sx, sy, k) * w)
      }
    }
  }
  return png
}

const whole = { x0: 0, y0: 0, x1: S - 1, y1: S - 1 }
const rounded = opaqueBox(source)
const jobs = [
  ['icon-192.png', source, rounded, 192],
  ['icon-512.png', source, rounded, 512]
]
for (const [name, png, box, size] of jobs) {
  writeFileSync(join(outDir, name), PNG.sync.write(resample(png, box, size)))
}
const bleed = fullBleed()
writeFileSync(join(outDir, 'icon-maskable-512.png'), PNG.sync.write(resample(bleed, whole, 512)))
writeFileSync(join(outDir, 'apple-touch-icon-180.png'), PNG.sync.write(resample(bleed, whole, 180)))
console.log('web app icons written to', outDir)
