import { useCallback, useEffect, useState } from 'react'
import { resolveWebRoute, webRoutePath, type WebRoute } from './web-route'

export function useWebRoute(): { route: WebRoute; navigate: (route: WebRoute) => void } {
  const [route, setRoute] = useState<WebRoute>(() => resolveWebRoute(window.location))

  useEffect(() => {
    const syncFromLocation = (): void => setRoute(resolveWebRoute(window.location))
    window.addEventListener('popstate', syncFromLocation)
    return () => window.removeEventListener('popstate', syncFromLocation)
  }, [])

  const navigate = useCallback(
    (next: WebRoute): void => {
      if (next === route) {
        return
      }
      window.history.pushState(null, '', webRoutePath(window.location.pathname, next))
      setRoute(next)
    },
    [route]
  )

  return { route, navigate }
}
