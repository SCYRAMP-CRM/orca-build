import type { TreeNode } from './tree/tree-node'

type Row = { node: TreeNode; level: number }
export type ListAction =
  | { do: 'choose' | 'toggle' | 'press' | 'openAll' | 'move'; node: TreeNode }
  | { do: 'find' | 'close' }
  | { do: 'zoom'; by: number | null }

/** What a key does in the tree: the usual tree keys, letters jump to a name, and a few of our own. */
export function listKey(
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'timeStamp'>,
  rows: readonly Row[],
  chosen: number,
  typed: { text: string; at: number }
): ListAction | null {
  if (event.ctrlKey || event.metaKey || event.altKey || rows.length === 0) {
    return null
  }
  const node = rows[chosen]?.node
  const choose = (index: number): ListAction | null =>
    rows[index] ? { do: 'choose', node: rows[index].node } : null
  switch (event.key) {
    case 'ArrowDown':
      return choose(Math.min(rows.length - 1, chosen + 1))
    case 'ArrowUp':
      return choose(Math.max(0, chosen - 1))
    case 'Home':
      return choose(0)
    case 'End':
      return choose(rows.length - 1)
    case 'PageDown':
      return choose(Math.min(rows.length - 1, chosen + 10))
    case 'PageUp':
      return choose(Math.max(0, chosen - 10))
    case 'ArrowRight':
      if (!node || node.card.children === 0) {
        return null
      }
      return node.open ? choose(chosen + 1) : { do: 'toggle', node }
    case 'ArrowLeft':
      if (node?.open) {
        return { do: 'toggle', node }
      }
      return node?.parent ? { do: 'choose', node: node.parent } : null
    case 'Enter':
    case ' ':
      return node ? { do: 'press', node } : null
    case '*':
      return node && node.card.children > 0 ? { do: 'openAll', node } : null
    case '/':
      return { do: 'find' }
    case 'Escape':
      return { do: 'close' }
    case '+':
    case '=':
      return { do: 'zoom', by: 1.25 }
    case '-':
      return { do: 'zoom', by: 0.8 }
    case '0':
      return { do: 'zoom', by: null }
    case 'F2':
      return node && node.kind === 'node' ? { do: 'move', node } : null
    default:
  }
  if (event.key.length !== 1) {
    return null
  }
  typed.text = event.timeStamp - typed.at > 700 ? event.key : typed.text + event.key
  typed.at = event.timeStamp
  const wanted = typed.text.toLowerCase()
  const start = typed.text.length === 1 ? chosen + 1 : Math.max(0, chosen)
  for (let i = 0; i < rows.length; i++) {
    const at = (start + i) % rows.length
    if (rows[at].node.card.name.toLowerCase().startsWith(wanted)) {
      return choose(at)
    }
  }
  return null
}
