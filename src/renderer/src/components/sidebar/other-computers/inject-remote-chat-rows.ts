import { projectNameKey } from '../../../../../shared/chat-names/other-computer-chats'
import type { OtherComputerChat } from '../../../../../shared/chat-names/other-computer-chats'
import type { HostSectionRow } from '../../../../../shared/sidebar-list/hosts/host-section-rows'

/** The project whose group a header row draws, as a name; null for any other kind of header. */
export function projectHeaderName(row: HostSectionRow): string | null {
  if (row.type !== 'header' || row.icon.kind !== 'project' || !row.repo) {
    return null
  }
  return row.repo.displayName
}

/** The projects this computer's list draws, by projectNameKey, whether or not they are folded. */
export function localProjectKeys(rows: readonly HostSectionRow[]): Set<string> {
  const keys = new Set<string>()
  for (const row of rows) {
    const name = projectHeaderName(row)
    const key = name ? projectNameKey(name) : ''
    if (key) {
      keys.add(key)
    }
  }
  return keys
}

/** Puts each project's chats of the other computers at the end of that project's rows, one row per chat.
 *  A project with the same name drawn twice (two hosts) gets the chats once, under the first. A folded
 *  project hides them with its other rows. With nothing to place the same array comes back. */
export function injectRemoteChatRows(
  rows: HostSectionRow[],
  inProjects: ReadonlyMap<string, readonly OtherComputerChat[]>,
  collapsedGroups: ReadonlySet<string>
): HostSectionRow[] {
  if (inProjects.size === 0) {
    return rows
  }
  const out: HostSectionRow[] = []
  const done = new Set<string>()
  let pending: HostSectionRow[] = []
  const flush = (): void => {
    out.push(...pending)
    pending = []
  }
  for (const row of rows) {
    if (row.type === 'header' || row.type === 'host-header') {
      flush()
    }
    out.push(row)
    const name = projectHeaderName(row)
    const key = name ? projectNameKey(name) : ''
    const chats = key ? inProjects.get(key) : undefined
    if (
      row.type === 'header' &&
      chats &&
      !done.has(key) &&
      !collapsedGroups.has(row.collapseKey ?? row.key)
    ) {
      done.add(key)
      pending = chats.map((chat) => ({ type: 'remote-chat', key: `remote:${chat.key}`, chat }))
    } else if (row.type === 'header' && key && !done.has(key)) {
      // A folded project owns the chats but hides them; a later copy of the same name must not show them.
      done.add(key)
    }
  }
  flush()
  return out
}
