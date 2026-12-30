import { WorktreeHostContextBadge } from '../workspace-card/host/WorktreeHostContextBadge'

export function ChatMachineBadge({ name }: { name: string }): React.JSX.Element {
  return (
    <span data-chat-machine="" className="flex min-w-0 max-w-full items-start">
      <WorktreeHostContextBadge label={name} title={name} className="max-w-full" />
    </span>
  )
}
