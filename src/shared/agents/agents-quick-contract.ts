import type { AgentChatMessage } from './agents-chat-contract'
import type { AgentPage, AgentRequestKey } from './agents-contract'

export type AgentQuickInput = AgentRequestKey & {
  instanceId: string
  text: string
  floorId?: string
  home?: boolean
}

export type AgentQuickTarget = {
  assignmentId: string
  chatId: string
  chatName: string
  floorId?: string
  floorName?: string
}

export type AgentQuickEntry = AgentQuickTarget & { text: string; createdAt: number }

export type AgentQuickResult =
  | ({ status: 'assigned' } & AgentQuickTarget)
  | { status: 'busy' }
  | { status: 'clarify'; floors: { id: string; name: string }[] }

export type AgentQuickStatus =
  | { status: 'pending' }
  | { status: 'complete'; reply: AgentChatMessage }
  | { status: 'failed'; message: string }

export type AgentsQuickRpc = {
  'agents.quick.ask': [AgentQuickInput, AgentQuickResult]
  'agents.quick.status': [{ instanceId: string; assignmentId: string }, AgentQuickStatus]
  'agents.quick.list': [
    { instanceId: string; cursor?: string; limit?: number },
    AgentPage<AgentQuickEntry>
  ]
}
