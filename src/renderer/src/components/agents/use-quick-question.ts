import { useRef, useState } from 'react'
import type { AgentQuickEntry, AgentQuickResult } from '../../../../shared/agents/agents-contract'
import type { AgentsCall, AgentsFailure, FloorOption } from './agents-api'
import { toAgentsFailure } from './agents-api'
import { readChatDraft, writeChatDraft } from './agents-chat-model'
import { newRequestKey } from './agents-model'

export type QuickRoute = 'auto' | 'home' | FloorOption
export type QuickQuestion = Omit<AgentQuickEntry, 'createdAt'>
type Draft = { text: string; route: QuickRoute; requestKey?: string }
type Notice = { draft: Draft } & (
  | { status: 'sending' }
  | { status: 'error'; failure: AgentsFailure }
  | Exclude<AgentQuickResult, { status: 'assigned' }>
)

function isRoute(value: unknown): value is QuickRoute {
  return (
    value === 'auto' ||
    value === 'home' ||
    (!!value &&
      typeof value === 'object' &&
      'id' in value &&
      typeof value.id === 'string' &&
      'name' in value &&
      typeof value.name === 'string')
  )
}

function readDraft(key: string): Draft {
  const saved = readChatDraft(key)
  if (saved) {
    try {
      const draft: unknown = JSON.parse(saved)
      if (
        draft &&
        typeof draft === 'object' &&
        'text' in draft &&
        typeof draft.text === 'string' &&
        'route' in draft &&
        isRoute(draft.route)
      ) {
        return {
          text: draft.text,
          route: draft.route,
          requestKey:
            'requestKey' in draft && typeof draft.requestKey === 'string'
              ? draft.requestKey
              : undefined
        }
      }
    } catch {
      // Only a complete draft can carry its retry identity across reopen.
    }
  }
  return { text: '', route: 'auto' }
}

export function useQuickQuestion(
  call: AgentsCall,
  instanceId: string,
  draftKey: string,
  onAssigned: (question: QuickQuestion) => void
) {
  const [draft, setDraft] = useState(() => readDraft(draftKey))
  const [notice, setNotice] = useState<Notice | null>(null)
  const current = useRef(draft)
  const sending = useRef(false)
  const canSend = draft.text.trim().length > 0 && draft.text.trim().length <= 20_000

  function save(next: Draft): void {
    current.current = next
    setDraft(next)
    writeChatDraft(draftKey, next.text ? JSON.stringify(next) : '')
  }

  function edit(text: string, route: QuickRoute): void {
    if (!sending.current) {
      setNotice(null)
    }
    save({ text, route })
  }

  async function send(source: Draft, floor?: FloorOption): Promise<void> {
    const text = source.text.trim()
    if (sending.current || !text || text.length > 20_000) {
      return
    }
    sending.current = true
    const route = floor ?? source.route
    const requestKey = (!floor && source.requestKey) || newRequestKey()
    const attempt = { text: source.text, route, requestKey }
    if (current.current === source) {
      save(attempt)
    }
    setNotice({ status: 'sending', draft: attempt })
    try {
      const result = await call('agents.quick.ask', {
        instanceId,
        requestKey,
        text,
        ...(route === 'home' ? { home: true } : route !== 'auto' ? { floorId: route.id } : {})
      })
      if (result.status === 'assigned') {
        // Another question can be typed or the dialog reopened before this answer arrives.
        if (readDraft(draftKey).requestKey === requestKey) {
          writeChatDraft(draftKey, '')
        }
        if (current.current === attempt) {
          current.current = { text: '', route }
          setDraft(current.current)
        }
        setNotice(null)
        onAssigned({ ...result, text })
      } else {
        setNotice({ ...result, draft: attempt })
      }
    } catch (error) {
      setNotice({ status: 'error', draft: attempt, failure: toAgentsFailure(error) })
    }
    sending.current = false
  }

  return { draft, notice, canSend, edit, send }
}
