import { useSyncExternalStore } from 'react'
import { SAM_CRM_ADDRESS_EVENT } from './sam-crm-route'

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  window.addEventListener(SAM_CRM_ADDRESS_EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(SAM_CRM_ADDRESS_EVENT, onChange)
  }
}

/** The address's query, redrawn when the CRM screens move to another page (they only replace the address). */
export function useSamCrmAddress(): string {
  return useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => ''
  )
}
