import type { ChatNamesStatus } from './chat-names-contract'

/** A computer that last told the CRM about itself this recently is taken to be running. */
export const COMPUTER_FRESH_MS = 3 * 60_000

/** open: its address answers, so its live chat can be opened there. offline: nothing answers; the
 *  row is greyed and cannot be opened. no-address: it looks like it is running, but this browser was
 *  never told where to open it. checking: the first answer is still on its way. */
export type OtherComputerChatState = 'open' | 'offline' | 'no-address' | 'checking'

export type OtherComputerChat = {
  key: string
  chatId: string
  chatName: string
  workspaceName: string
  deviceId: string
  /** The name the computer calls itself, shown as the row's tag. */
  computerName: string
  lastActiveAt: string | null
  state: OtherComputerChatState
  /** Where that computer's Orca opens; null until the owner saves it. */
  address: string | null
}

export type OtherComputerGroup = {
  deviceId: string
  computerName: string
  address: string | null
  state: OtherComputerChatState
  lastSyncAt: string | null
}

const time = (value: string | null | undefined): number => {
  const parsed = value ? Date.parse(value) : Number.NaN
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY
}

function computerState(args: {
  address: string | null
  reachable: boolean | undefined
  lastSyncAt: string | null
  now: number
}): OtherComputerChatState {
  if (args.address) {
    return args.reachable === undefined ? 'checking' : args.reachable ? 'open' : 'offline'
  }
  return args.now - time(args.lastSyncAt) <= COMPUTER_FRESH_MS ? 'no-address' : 'offline'
}

/** The chats of the owner's other computers, from this computer's copy of the CRM list, newest
 *  first. Nothing here needs the other computer to be running. `reachable` holds what the
 *  browser found when it tried each computer's saved address. */
export function otherComputerChats(args: {
  status: ChatNamesStatus
  reachable: Readonly<Record<string, boolean | undefined>>
  now: number
}): { chats: OtherComputerChat[]; computers: OtherComputerGroup[] } {
  const { status } = args
  const addresses = status.addresses ?? {}
  const groups = new Map<string, OtherComputerGroup>()
  const group = (deviceId: string, name: string, lastSyncAt: string | null): OtherComputerGroup => {
    const known = groups.get(deviceId)
    if (known) {
      return known
    }
    const address = addresses[deviceId] ?? null
    const created: OtherComputerGroup = {
      deviceId,
      computerName: name,
      address,
      lastSyncAt,
      state: computerState({
        address,
        reachable: args.reachable[deviceId],
        lastSyncAt,
        now: args.now
      })
    }
    groups.set(deviceId, created)
    return created
  }
  for (const computer of status.computers) {
    if (computer.deviceId !== status.thisDeviceId) {
      group(computer.deviceId, computer.name, computer.lastSyncAt)
    }
  }
  const chats: OtherComputerChat[] = []
  for (const chat of status.chats) {
    if (chat.deviceId === status.thisDeviceId) {
      continue
    }
    const owner = group(chat.deviceId, chat.computerName, null)
    chats.push({
      key: `${chat.deviceId}:${chat.chatId}`,
      chatId: chat.chatId,
      chatName: chat.chatName,
      workspaceName: chat.workspaceName,
      deviceId: chat.deviceId,
      computerName: owner.computerName,
      lastActiveAt: chat.lastActiveAt,
      state: owner.state,
      address: owner.address
    })
  }
  chats.sort((a, b) => time(b.lastActiveAt) - time(a.lastActiveAt) || a.key.localeCompare(b.key))
  return { chats, computers: [...groups.values()] }
}
