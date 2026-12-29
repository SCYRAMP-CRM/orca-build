const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const BASE = DIGITS.length

/** A key that sorts between two others, so putting a node between two never renumbers the rest. */
export function keyBetween(before: string | null, after: string | null): string {
  const low = before ?? ''
  const high = after !== null && after > low ? after : null
  let key = ''
  let open = high === null
  for (let i = 0; ; i++) {
    const a = i < low.length ? DIGITS.indexOf(low[i]!) : 0
    const b = open ? BASE : i < high!.length ? DIGITS.indexOf(high![i]!) : 0
    if (b - a > 1) {
      // Appending is the usual case; small steps keep keys short.
      return key + DIGITS[open && i >= 1 ? a + 1 : a + ((b - a) >> 1)]
    }
    key += DIGITS[a]
    if (b > a) {
      open = true
    }
  }
}
