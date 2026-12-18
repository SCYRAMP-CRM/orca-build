import { useEffect, useMemo } from 'react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { placeOtherComputerChats } from '../../../../../shared/chat-names/other-computer-chats'
import type { HostSectionRow } from '../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { WorktreeGroupBy } from '../../../../../shared/sidebar-list/row-types'
import { injectRemoteChatRows, localProjectKeys } from './inject-remote-chat-rows'
import { publishLocalProjectKeys } from './local-project-keys-store'
import { useChatListView } from './chat-list-view-store'
import { useOtherComputerChats } from './use-other-computer-chats'

const NO_PROJECTS: ReadonlySet<string> = new Set()

/** The list's rows with the other computers' chats placed inside the projects that carry their project's
 *  name. Web client only, and only while projects are the grouping: with any other grouping there is no
 *  project group to sit in, so every chat stays in the "Other computers" block. Other rows are untouched. */
export function useRowsWithRemoteChats(
  rows: HostSectionRow[],
  groupBy: WorktreeGroupBy,
  collapsedGroups: ReadonlySet<string>
): HostSectionRow[] {
  const model = useOtherComputerChats()
  // The Devices view draws the other computers' threads under their own device, never among this computer's.
  const view = useChatListView()
  const enabled =
    isWebClientLocation() &&
    view === 'projects' &&
    groupBy === 'repo' &&
    model.ready &&
    model.connected
  const projects = useMemo(() => (enabled ? localProjectKeys(rows) : NO_PROJECTS), [enabled, rows])
  // The block reads the same names, so a chat is in exactly one of the two places.
  useEffect(() => {
    publishLocalProjectKeys(projects)
  }, [projects])
  useEffect(() => () => publishLocalProjectKeys(NO_PROJECTS), [])
  const placement = useMemo(
    () => placeOtherComputerChats(model.chats, projects),
    [model.chats, projects]
  )
  return useMemo(
    () => injectRemoteChatRows(rows, placement.inProjects, collapsedGroups),
    [rows, placement.inProjects, collapsedGroups]
  )
}
