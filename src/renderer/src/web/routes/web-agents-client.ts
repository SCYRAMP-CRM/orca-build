import { createFloorRpc } from '../../../../shared/floor/floor-rpc-client'
import type { Floor } from '../../../../shared/floor/floor-types'
import type { AgentsCall, AgentsHost, FloorOption } from '@/components/agents/agents-api'
import { callRuntimeResult } from '../runtime/client/web-runtime-calls'

const AGENTS_TIMEOUT_MS = 30_000

/** Every `agents.*` call goes to the paired server, which decides who the caller is and what they may do. */
export const callAgents: AgentsCall = (method, params) =>
  callRuntimeResult(method, params ?? undefined, AGENTS_TIMEOUT_MS)

/** The Floors (Orca Projects) this computer knows; ids are the opaque Project ids. */
export async function listAgentFloors(): Promise<FloorOption[]> {
  const rpc = createFloorRpc((method, params) => callRuntimeResult(method, params))
  const floors: Floor[] = await rpc.list()
  return floors.map((floor) => ({ id: floor.id, name: floor.displayName }))
}

export function createWebAgentsHost(openChat: AgentsHost['openChat']): AgentsHost {
  return { call: callAgents, listFloors: listAgentFloors, openChat, simulated: false }
}
