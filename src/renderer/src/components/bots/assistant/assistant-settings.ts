import { useCallback, useEffect, useState } from 'react'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { AssistantChatSettings } from '../../../../../shared/bots/bot-assistant'

const CHANGED = 'orca-assistant-settings-changed'
const OFF: AssistantChatSettings = {
  enabled: false,
  maxWorkers: 10,
  livePlaces: [],
  holdTestFolders: [],
  holdJobs: false
}

/** The Assistant's switch and worker limit on this computer. */
export function useAssistantSettings(target: RuntimeClientTarget): {
  settings: AssistantChatSettings | null
  save: (change: Partial<AssistantChatSettings>) => Promise<void>
} {
  const [settings, setSettings] = useState<AssistantChatSettings | null>(null)
  useEffect(() => {
    let live = true
    const read = (): void => {
      void callRuntimeRpc<AssistantChatSettings>(target, 'bots.assistant.settings', {})
        .then((next) => live && setSettings(next))
        // A host without the Assistant has it off.
        .catch(() => live && setSettings(OFF))
    }
    read()
    window.addEventListener(CHANGED, read)
    return () => {
      live = false
      window.removeEventListener(CHANGED, read)
    }
  }, [target])
  const save = useCallback(
    async (change: Partial<AssistantChatSettings>) => {
      const next = await callRuntimeRpc<AssistantChatSettings>(
        target,
        'bots.assistant.settings',
        change
      )
      setSettings(next)
      window.dispatchEvent(new Event(CHANGED))
    },
    [target]
  )
  return { settings, save }
}
