import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { writeSecureJsonFile } from '../../shared/secure-storage/secure-file'
import type {
  ChatNamesComputer,
  ChatNamesProblem,
  ListedChatName
} from '../../shared/chat-names/chat-names-contract'

/** This computer's copy: its key and the last list the CRM sent back. Owner-only on disk. */
export type ChatNamesState = {
  code: string
  lastSentAt: string | null
  problem: ChatNamesProblem | null
  computers: ChatNamesComputer[]
  chats: ListedChatName[]
}

const statePath = (userDataPath: string): string => join(userDataPath, 'orca-chat-names.json')

export function readChatNamesState(userDataPath: string): ChatNamesState | null {
  try {
    const state = JSON.parse(readFileSync(statePath(userDataPath), 'utf8')) as ChatNamesState
    return typeof state.code === 'string' && Array.isArray(state.chats) ? state : null
  } catch {
    return null
  }
}

export function writeChatNamesState(userDataPath: string, state: ChatNamesState): void {
  writeSecureJsonFile(statePath(userDataPath), state)
}

export function removeChatNamesState(userDataPath: string): void {
  rmSync(statePath(userDataPath), { force: true })
}
