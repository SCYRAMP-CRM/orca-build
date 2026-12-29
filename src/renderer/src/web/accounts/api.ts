import { entryBindHeader, newEntryBind, saveEntryBind } from '../direct-entry/local-entry-bind'

// A path starts with "/" and is what follows /orca-accounts ("/codebases/ID/tabs"). The request carries the browser's sign-in cookie (same origin), is never cached, never follows a redirect, and
// carries this browser's second value (the "bind" header) like the Files page; when the server asks for it, it is made and the request is sent once more.

export const ACCOUNTS_API = '/orca-accounts'

export async function accountsFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = (): Promise<Response> =>
    fetch(`${ACCOUNTS_API}${path}`, {
      ...init,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        Accept: 'application/json',
        ...entryBindHeader(),
        ...(init.headers as Record<string, string> | undefined)
      }
    })
  const first = await send()
  if (first.status === 401 && first.headers.get('x-orca-bind') === 'required') {
    saveEntryBind((await newEntryBind()).bind)
    return send()
  }
  return first
}
