import {
  useCallback,
  useEffect,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  createElement
} from 'react'

// The original page keeps its place in the address (?tab=, ?row=, ?open=) with the router's useSearchParams and Link. Orca's web client has no router, so this is the same two names over the browser's
// own history: the page can keep the original lines and only the module name changes. The path never changes; only the query does.

const EVENT = 'accounts-params-changed'

const read = () => window.location.search

function subscribeToHistory(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange)
  window.addEventListener(EVENT, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(EVENT, onChange)
  }
}

type SetParams = (
  next: URLSearchParams | ((previous: URLSearchParams) => URLSearchParams),
  options?: { replace?: boolean }
) => void

/** [params, setParams]: the same shape as the router's hook. */
export function useSearchParams(): [URLSearchParams, SetParams] {
  const [search, setSearch] = useState(read)
  useEffect(() => {
    const onChange = () => setSearch(read())
    onChange()
    return subscribeToHistory(onChange)
  }, [])
  const set = useCallback<SetParams>((next, options) => {
    const current = new URLSearchParams(read())
    const value = typeof next === 'function' ? next(current) : next
    const query = value.toString()
    const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    if (options?.replace) window.history.replaceState(window.history.state, '', url)
    else window.history.pushState(window.history.state, '', url)
    window.dispatchEvent(new Event(EVENT))
  }, [])
  return [new URLSearchParams(search), set]
}

/** useAccountsParams() -> { get }: the read-only part, for a page that only reads ?row= or ?open=. */
export function useAccountsParams(): { get: (name: string) => string | null } {
  const [params] = useSearchParams()
  return { get: (name) => params.get(name) }
}

/** A link inside the page: the page changes without reloading. */
export function Link({
  to,
  onClick,
  children,
  ...rest
}: { to: string; children?: ReactNode } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  // `to` is a query ("?tab=email") or an address of the page ("/accounts?row=ID"): only its query is used, the page stays where it is.
  const query = to.includes('?') ? to.slice(to.indexOf('?')) : `?${to}`
  const href = `${window.location.pathname}${query}`
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      rest.target === '_blank'
    )
      return
    e.preventDefault()
    window.history.pushState(window.history.state, '', href)
    window.dispatchEvent(new Event(EVENT))
  }
  return createElement('a', { ...rest, href, onClick: click }, children)
}

export const AccountsLink = Link
