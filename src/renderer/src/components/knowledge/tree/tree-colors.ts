export type TreeColors = {
  background: string
  node: string
  hover: string
  line: string
  text: string
  dim: string
  selected: string
  selectedText: string
  selectedDim: string
  ghostLine: string
  moved: string
  yours: string
  new: string
}

const NAMES: Record<keyof TreeColors, string> = {
  background: '--kt-background',
  node: '--kt-node',
  hover: '--kt-hover',
  line: '--kt-line',
  text: '--kt-text',
  dim: '--kt-dim',
  selected: '--kt-selected',
  selectedText: '--kt-selected-text',
  selectedDim: '--kt-selected-dim',
  ghostLine: '--kt-ghost-line',
  moved: '--kt-moved',
  yours: '--kt-yours',
  new: '--kt-new'
}

/** The canvas uses the page's own colours, so the light theme needs no second drawing. */
export function readColors(element: Element): TreeColors {
  const style = getComputedStyle(element)
  const read = (name: string): string => style.getPropertyValue(name).trim() || '#888'
  return {
    background: read(NAMES.background),
    node: read(NAMES.node),
    hover: read(NAMES.hover),
    line: read(NAMES.line),
    text: read(NAMES.text),
    dim: read(NAMES.dim),
    selected: read(NAMES.selected),
    selectedText: read(NAMES.selectedText),
    selectedDim: read(NAMES.selectedDim),
    ghostLine: read(NAMES.ghostLine),
    moved: read(NAMES.moved),
    yours: read(NAMES.yours),
    new: read(NAMES.new)
  }
}
