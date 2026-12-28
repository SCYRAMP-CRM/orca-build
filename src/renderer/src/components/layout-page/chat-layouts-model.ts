import { paneKey, type LayoutSnapshot } from './layout-model'

export const LAYOUT_NAME_MAX = 80

/** The next free "Layout N": the smallest number not used by a saved name, so a fresh save never repeats one. */
export function defaultLayoutName(taken: readonly string[], base: string): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()))
  for (let n = 1; n < 10_000; n += 1) {
    const candidate = `${base} ${n}`
    if (!used.has(candidate.toLowerCase())) {
      return candidate
    }
  }
  return `${base} ${taken.length + 1}`
}

/** What the person typed, as it is kept: one line, trimmed, 1 to 80 characters; null when empty. */
export function cleanLayoutName(raw: string): string | null {
  const name = raw.replace(/\s+/g, ' ').trim()
  return name && name.length <= LAYOUT_NAME_MAX ? name : null
}

/** The chats of a layout in screen order, each once, as the titles the window can name; a missing one is `null`. */
export function layoutChatTitles(
  snapshot: LayoutSnapshot,
  titleOf: (key: string) => string | undefined
): (string | null)[] {
  const titles: (string | null)[] = []
  for (const screen of snapshot.screens) {
    for (const tab of screen.tabs) {
      titles.push(titleOf(paneKey(tab)) ?? null)
    }
  }
  return titles
}

/** One short line for a row: the first names, then how many more. */
export function summarizeNames(
  names: readonly string[],
  limit: number
): { shown: string[]; more: number } {
  return { shown: names.slice(0, limit), more: Math.max(0, names.length - limit) }
}
