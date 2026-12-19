import type { AgentErrorCode } from '../../shared/agents/agents-contract'

/** A refusal the Agents page can show by `code`; mapped to the RPC error code unchanged. */
export class AgentsError extends Error {
  constructor(
    readonly code: AgentErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'AgentsError'
  }
}
