import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  ChatNamesComputer,
  ChatNamesProblem,
  ListedChatName
} from '../../shared/chat-names/chat-names-contract'

/** This computer's copy: its key and the last list the CRM sent back. Owner-only on disk. */
export type ChatNamesState = {
  code: string
  /** The name of the account a sign-in connected this computer to; a typed code leaves it out. */
  account?: string
  lastSentAt: string | null
  problem: ChatNamesProblem | null
  computers: ChatNamesComputer[]
  chats: ListedChatName[]
}

const statePath = (userDataPath: string): string => join(userDataPath, 'orca-chat-names.json')

/** The second copy each write leaves, read only when the current file does not parse. */
export const STATE_BACKUP_SUFFIX = '.bak'

function decodeState(text: string): ChatNamesState | null {
  try {
    const state: ChatNamesState = JSON.parse(text)
    return typeof state?.code === 'string' && Array.isArray(state.chats) ? state : null
  } catch {
    return null
  }
}

export async function readChatNamesState(userDataPath: string): Promise<ChatNamesState | null> {
  let text: string
  try {
    text = await readFile(statePath(userDataPath), 'utf8')
  } catch {
    // No current file means never connected, or disconnected: the second copy must not undo that.
    return null
  }
  // A sudden shutdown can leave the file unreadable, and with it the only copy of the key.
  const state =
    decodeState(text) ??
    decodeState(
      await readFile(statePath(userDataPath) + STATE_BACKUP_SUFFIX, 'utf8').catch(() => '')
    )
  return state
}

export type ChatNamesWrite = (
  dir: string,
  op: 'state' | 'addresses',
  value: unknown
) => Promise<void>
export async function writeChatNamesState(
  persist: ChatNamesWrite,
  userDataPath: string,
  state: ChatNamesState
): Promise<void> {
  await persist(userDataPath, 'state', state)
}

export async function removeChatNamesState(userDataPath: string): Promise<void> {
  // The second copy first: stopped between the two, the computer is still just connected.
  await rm(statePath(userDataPath) + STATE_BACKUP_SUFFIX, { force: true })
  await rm(statePath(userDataPath), { force: true })
}
