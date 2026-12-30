import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { sidebarChatTitle } from '../bots/BotSidebarChatGroup'
import { useLayoutChatDirectory } from './layout-chat-directory'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { listLayoutChats, type LayoutCatalog, type LayoutChatRow } from './layout-chats'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'

/** Names for the workspaces a chat can live in: git workspaces (with their project) and folder workspaces. */
export function useLayoutCatalog(): LayoutCatalog {
  const worktreesByRepo = useAppStore(selectWorktreesByRepo)
  const repos = useAppStore((state) => state.repos)
  const folderWorkspaces = useAppStore(selectFolderWorkspaces)
  return useMemo(() => {
    const projectOf = new Map<string, string>()
    for (const repo of repos ?? []) {
      projectOf.set(repo.id, repo.displayName)
    }
    const names = new Map<string, { name: string; project: string | null }>()
    for (const repoId of Object.keys(worktreesByRepo ?? {})) {
      for (const worktree of worktreesByRepo[repoId] ?? []) {
        names.set(worktree.id, {
          name: worktree.displayName || worktree.id,
          project: projectOf.get(repoId) ?? null
        })
      }
    }
    for (const folder of folderWorkspaces ?? []) {
      names.set(folder.id, { name: folder.name, project: null })
    }
    return { workspaceName: (worktreeId: string) => names.get(worktreeId) ?? null }
  }, [worktreesByRepo, repos, folderWorkspaces])
}

/** Every chat of every workspace this window knows. */
export function useLayoutChats(): LayoutChatRow[] {
  // oxlint-disable-next-line app-store-performance/no-whole-hot-map-selector -- the chat picker and the saved-layout names list every chat of every workspace, so they need every entry
  const tabsByWorktree = useAppStore((state) => state.unifiedTabsByWorktree)
  const catalog = useLayoutCatalog()
  const t = useTranslate()
  const directory = useLayoutChatDirectory((state) => state.bySession)
  const withNames = useMemo<LayoutCatalog>(
    () => ({
      ...catalog,
      chatName: (sessionId) => {
        const entry = directory[sessionId]
        if (!entry) {
          return null
        }
        const floor = entry.chat.agentChat?.floorName
        return {
          title: sidebarChatTitle(t, entry.chat),
          place: entry.bot.name,
          project: floor ?? t('components.layoutPage.homeChats', 'Home chats')
        }
      }
    }),
    [catalog, directory, t]
  )
  return useMemo(() => {
    const rows = listLayoutChats(tabsByWorktree, withNames)
    // Chats the agent list knows but whose tab this window has not loaded yet are listed too: a chat is a chat before its tab is here.
    const have = new Set(rows.map((row) => row.sessionId))
    const seen = new Set<string>()
    for (const entry of Object.values(directory)) {
      const { bot, chat } = entry
      if (
        have.has(chat.chatId) ||
        (chat.liveSessionId && have.has(chat.liveSessionId)) ||
        seen.has(chat.chatId) ||
        chat.closed ||
        chat.run ||
        chat.homeOf
      ) {
        continue
      }
      const worktreeId =
        chat.agentChat?.workspaceId ??
        (chat.origin === 'home' ? folderWorkspaceKey(bot.folderWorkspaceId) : null)
      if (!worktreeId) {
        continue
      }
      seen.add(chat.chatId)
      const named = withNames.chatName?.(chat.chatId)
      rows.push({
        worktreeId,
        tabId: `agent-session:${chat.chatId}`,
        sessionId: chat.chatId,
        title: named?.title ?? chat.title,
        workspaceName: named?.place ?? bot.name,
        projectName: named?.project ?? null
      })
    }
    return rows.sort(
      (a, b) => a.workspaceName.localeCompare(b.workspaceName) || a.title.localeCompare(b.title)
    )
  }, [tabsByWorktree, withNames, directory])
}
