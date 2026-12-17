import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  otherComputerChats,
  type OtherComputerChat,
  type OtherComputerGroup
} from '../../../../../shared/chat-names/other-computer-chats'
import { setChatNamesComputerAddress } from '@/web/routes/web-chat-names-client'
import { applyChatNamesStatus, refreshChatNames, useChatNamesStatus } from './chat-names-store'
import { probeComputerAddress } from './probe-computer-address'

export type OtherComputerChatsModel = {
  /** False until the first answer; the section stays hidden if this server cannot answer at all. */
  ready: boolean
  connected: boolean
  chats: OtherComputerChat[]
  computers: OtherComputerGroup[]
  saveAddress: (deviceId: string, address: string | null) => Promise<boolean>
}

/** The owner's other computers' chats for the sidebar. The names come from this server's copy of the
 *  CRM list, so they are there whichever computer this page was opened from and whether or not the
 *  other computer is running. Whether one can be opened is found by trying its saved address. */
export function useOtherComputerChats(): OtherComputerChatsModel {
  const status = useChatNamesStatus()
  const [reachable, setReachable] = useState<Record<string, boolean | undefined>>({})

  // Each time the list is read again, each saved address is tried again.
  useEffect(() => {
    if (!status) {
      return
    }
    let current = true
    void Promise.all(
      Object.entries(status.addresses ?? {}).map(
        async ([deviceId, address]) => [deviceId, await probeComputerAddress(address)] as const
      )
    ).then((results) => {
      if (current) {
        setReachable(Object.fromEntries(results))
      }
    })
    return () => {
      current = false
    }
  }, [status])

  const saveAddress = useCallback(
    async (deviceId: string, address: string | null): Promise<boolean> => {
      try {
        applyChatNamesStatus(await setChatNamesComputerAddress(deviceId, address))
        setReachable((previous) => ({ ...previous, [deviceId]: undefined }))
        void refreshChatNames()
        return true
      } catch {
        return false
      }
    },
    []
  )

  return useMemo(() => {
    if (!status) {
      return { ready: false, connected: false, chats: [], computers: [], saveAddress }
    }
    const { chats, computers } = otherComputerChats({ status, reachable, now: Date.now() })
    return { ready: true, connected: status.connected, chats, computers, saveAddress }
  }, [status, reachable, saveAddress])
}
