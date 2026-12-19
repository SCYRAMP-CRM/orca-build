import { useCallback, useState } from 'react'
import { callBotRpc } from '@/lib/bot-hosts'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { AgentsRpc } from '../../../../shared/agents/agents-contract'
import { parseRoutableExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { AgentsCall } from '../agents/agents-api'
import { AgentQuickDialog } from '../agents/AgentQuickDialog'

export default function BotQuickDialog(): React.JSX.Element {
  const t = useTranslate()
  const [{ instanceId, instanceName, hostId }] = useState(() => {
    const data = useAppStore.getState().modalData
    const host = typeof data.hostId === 'string' && parseRoutableExecutionHostId(data.hostId)
    if (!host || typeof data.instanceId !== 'string' || typeof data.instanceName !== 'string') {
      throw new Error(t('agents.quick.invalidDestination', 'Invalid Quick destination.'))
    }
    return { instanceId: data.instanceId, instanceName: data.instanceName, hostId: host.id }
  })
  const close = useAppStore((s) => s.closeModal)
  const call = useCallback<AgentsCall>(
    (method, params) => callBotRpc<AgentsRpc[typeof method][1]>({ hostId }, method, params),
    [hostId]
  )
  return (
    <AgentQuickDialog
      instanceId={instanceId}
      instanceName={instanceName}
      hostId={hostId}
      call={call}
      onClose={close}
    />
  )
}
