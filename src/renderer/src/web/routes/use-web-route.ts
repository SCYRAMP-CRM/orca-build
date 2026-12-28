import { useCallback, useEffect, useState } from 'react'
import { resolveWebRoute, webRouteUrl, type WebRoute } from './web-route'

export function useWebRoute(): {
  route: WebRoute
  /** `url` is for a page that has more than its route in its address (the CRM's Goals page). */
  navigate: (route: WebRoute, url?: string) => void
} {
  const [route, setRoute] = useState<WebRoute>(() => resolveWebRoute(window.location))

  useEffect(() => {
    const syncFromLocation = (): void => setRoute(resolveWebRoute(window.location))
    window.addEventListener('popstate', syncFromLocation)
    return () => window.removeEventListener('popstate', syncFromLocation)
  }, [])

  const navigate = useCallback(
    (next: WebRoute, url?: string): void => {
      if (next === route) {
        return
      }
      window.history.pushState(null, '', url ?? webRouteUrl(window.location.pathname, next))
      setRoute(next)
    },
    [route]
  )

  return { route, navigate }
}
