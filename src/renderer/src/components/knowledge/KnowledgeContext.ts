import { createContext, useContext, useSyncExternalStore } from 'react'
import type { KnowledgeSession } from './knowledge-session'
import type { SessionState } from './session-state'

export const KnowledgeContext = createContext<KnowledgeSession | null>(null)

export function useKnowledge(): KnowledgeSession {
  const session = useContext(KnowledgeContext)
  if (session === null) {
    throw new Error('This part belongs inside the knowledge page')
  }
  return session
}

export function useKnowledgeState(): SessionState {
  const session = useKnowledge()
  return useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot)
}
