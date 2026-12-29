export const FONT_FAMILY = '"Space Grotesk", "Geist", sans-serif'
export const NODE_FONT = `500 13px ${FONT_FAMILY}`
export const NAME_MAX = 280
export const PAD = 12
export const WORD_GAP = 14

let context: CanvasRenderingContext2D | null = null
let advances = new Map<string, number>()

/** Once the font has arrived the widths measured before it are wrong. */
export function forgetWidths(): void {
  advances = new Map()
}

function advance(char: string): number {
  let width = advances.get(char)
  if (width === undefined) {
    context ??= document.createElement('canvas').getContext('2d')
    if (context === null) {
      width = 7.5
    } else {
      context.font = NODE_FONT
      width = context.measureText(char).width
    }
    advances.set(char, width)
  }
  return width
}

/** Adds up single letters instead of measuring each name: 100,000 names take milliseconds, not a second. */
export function textWidth(text: string): number {
  let width = 0
  for (const char of text) {
    width += advance(char)
  }
  return width
}

/** The name as it is drawn: cut at `max` with an ellipsis. */
export function fitText(text: string, max: number): { text: string; width: number } {
  let width = 0
  let at = 0
  let cutAt = 0
  let cutWidth = 0
  const dots = advance('…')
  for (const char of text) {
    const next = width + advance(char)
    if (next + dots <= max) {
      cutAt = at + char.length
      cutWidth = next
    }
    if (next > max) {
      return { text: `${text.slice(0, cutAt).trimEnd()}…`, width: cutWidth + dots }
    }
    width = next
    at += char.length
  }
  return { text, width }
}
