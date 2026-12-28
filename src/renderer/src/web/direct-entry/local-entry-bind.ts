// Why: the host's sign-in cookie is shared with every local server of this host name, so making a device also needs
// a value only this origin's own page keeps. The page makes it, keeps it in its own storage, and gives the host only
// its SHA-256 at sign-in; the host never sees the value until the page asks for a device.
const BIND_KEY = 'orca-local-entry-bind'
export const BIND_HEADER = 'x-orca-entry-bind'

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

/** A fresh secret for one sign-in: the page keeps `bind`, the host gets `bindHash`. */
export async function newEntryBind(): Promise<{ bind: string; bindHash: string }> {
  const bind = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bind))
  return { bind, bindHash: base64url(new Uint8Array(digest)) }
}

export function saveEntryBind(value: string): void {
  try {
    window.localStorage.setItem(BIND_KEY, value)
  } catch {
    // Without storage the host asks for a fresh sign-in each time.
  }
}

export function clearEntryBind(): void {
  try {
    window.localStorage.removeItem(BIND_KEY)
  } catch {
    // Nothing to clear.
  }
}

export function entryBindHeader(): Record<string, string> {
  try {
    const value = window.localStorage.getItem(BIND_KEY)
    return value ? { [BIND_HEADER]: value } : {}
  } catch {
    return {}
  }
}

// Routes of this host that need the bind value besides the cookie.
const BOUND_PATHS = ['/orca-connect', '/orca-crm/', '/orca-auth/', '/sam-crm/api/', '/orca-voice/']

/** Adds the header to this origin's requests to those routes, once and only when it is not already there. */
export function installEntryBindFetch(): void {
  const original = window.fetch.bind(window)
  window.fetch = (input, init) => {
    try {
      const request = input instanceof Request ? input : null
      const url = new URL(
        request ? request.url : String(input instanceof URL ? input.href : input),
        window.location.href
      )
      if (
        url.origin === window.location.origin &&
        BOUND_PATHS.some((p) => url.pathname.startsWith(p))
      ) {
        const bind = entryBindHeader()[BIND_HEADER]
        if (bind) {
          const headers = new Headers(init?.headers ?? request?.headers)
          if (!headers.has(BIND_HEADER)) {
            headers.set(BIND_HEADER, bind)
          }
          return original(input, { ...init, headers })
        }
      }
    } catch {
      // A request this wrapper cannot read is sent as it is.
    }
    return original(input, init)
  }
}
