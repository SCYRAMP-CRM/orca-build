import { getPairedWebClientEnvironmentId } from '@/app-shell/platform/paired-web-client-host'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useThisComputerName } from '@/components/sidebar/other-computers/chat-names-store'
import { useShallow } from 'zustand/react/shallow'
import { useAppStore } from '@/store'
import { resolveQualifiedIndexedFolderWorkspace } from '@/store/folder-workspaces/folder-workspace-record-index'
import { runtimeHostStatusEntry } from '@/store/slices/runtime-status/views/runtime-host-status-entry'
import type { AppState } from '@/store/types'
import type { Bot } from '../../../../shared/bot-types'
import type { BotChatTreeChat } from '../../../../shared/bots/bot-chat-tree'
import {
  isUnresolvedOwnerHostId,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { folderIdOfSelector } from '../../../../shared/workspace/identity/workspace-scope'

export function chatFolderId(
  bot: Pick<Bot, 'id' | 'folderWorkspaceId' | 'chatSessionId'>,
  chat: Pick<BotChatTreeChat, 'chatId' | 'agentChat' | 'origin'>
): string | undefined {
  const source = chat.agentChat
  if (source) {
    if (
      source.instanceId !== bot.id ||
      source.chatId !== chat.chatId ||
      source.role === 'worker' ||
      !source.persisted
    ) {
      return undefined
    }
    if (source.workspaceId) {
      return folderIdOfSelector(source.workspaceId)
    }
  }
  return chat.origin === 'home' && chat.chatId === bot.chatSessionId
    ? bot.folderWorkspaceId
    : undefined
}

type ChatPlacementState = Pick<
  AppState,
  | 'folderWorkspaces'
  | 'repos'
  | 'projectGroups'
  | 'runtimeEnvironments'
  | 'runtimeStatusByEnvironmentId'
>

// A worker on another computer does not move the chat that started it.
export function resolveChatPlacement(
  state: ChatPlacementState,
  folderId: string | undefined,
  ownName: string | null,
  registeredHomeHost?: ExecutionHostId
): { hostId: ExecutionHostId; machine: string } | null {
  if (!folderId) {
    return null
  }
  const record = resolveQualifiedIndexedFolderWorkspace(state, folderId)
  // A numbered Home can have a persisted registry record and a backing folder excluded
  // from the visible catalog. A visible assignment still takes precedence.
  const hostId =
    record.kind === 'selected'
      ? record.value.hostId
      : record.kind === 'missing'
        ? registeredHomeHost
        : undefined
  if (!hostId || isUnresolvedOwnerHostId(hostId)) {
    return null
  }
  const host = parseExecutionHostId(hostId)
  if (
    host?.kind === 'local' ||
    (host?.kind === 'runtime' && host.environmentId === getPairedWebClientEnvironmentId(state))
  ) {
    const machine = ownName?.trim()
    return machine ? { hostId, machine } : null
  }
  if (
    host?.kind === 'runtime' &&
    state.runtimeEnvironments?.some((env) => env.id === host.environmentId)
  ) {
    const machine = runtimeHostStatusEntry(
      state.runtimeStatusByEnvironmentId,
      host.environmentId
    )?.status?.machineName?.trim()
    return machine ? { hostId, machine } : null
  }
  return null
}

export function useChatPlacement(
  folderId: string | undefined,
  registeredHomeHost?: ExecutionHostId
) {
  const ownName = useThisComputerName()
  return useAppStore(
    useShallow((state: AppState) =>
      isWebClientLocation()
        ? resolveChatPlacement(state, folderId, ownName, registeredHomeHost)
        : null
    )
  )
}
