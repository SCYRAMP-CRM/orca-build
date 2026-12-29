import { useCallback, useState } from 'react'
import { callKnowledge } from '@/components/knowledge/knowledge-client'
import { KnowledgePage, type KnowledgeAddress } from '@/components/knowledge/KnowledgePage'

/** `/?page=knowledge&structure=…&node=…`: the address always names what is shown, so it can be kept and opened again. */
export default function WebKnowledge(): React.JSX.Element {
  const [address] = useState<KnowledgeAddress>(() => {
    const params = new URLSearchParams(window.location.search)
    return { node: params.get('node'), structure: params.get('structure') }
  })
  const keep = useCallback((next: KnowledgeAddress): void => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('page') !== 'knowledge') {
      return
    }
    for (const key of ['structure', 'node'] as const) {
      const value = next[key]
      if (value) {
        url.searchParams.set(key, value)
      } else {
        url.searchParams.delete(key)
      }
    }
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, '', url)
    }
  }, [])
  return <KnowledgePage call={callKnowledge} address={address} onAddress={keep} />
}
