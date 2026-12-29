import type { Check } from '../knowledge-types'

/** What the library already says; a press opens the node it stands in. */
export function FoundFact({
  found,
  onOpen
}: {
  found: Check['found'][number]
  onOpen: (node: string) => void
}): React.JSX.Element {
  return (
    <button type="button" className="knowledge-card-button" onClick={() => onOpen(found.node.id)}>
      <span>{found.text}</span>
      <span className="knowledge-dim text-xs">
        {found.path.length > 0 ? found.path.join(' › ') : found.node.name}
      </span>
    </button>
  )
}
