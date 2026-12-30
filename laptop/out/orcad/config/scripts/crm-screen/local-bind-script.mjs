// local-bind-script.mjs - runs in the browser on this computer's own address, before the app (and inside the CRM frames).
// Adds the page's own second value to every same-origin request, so a copied cookie alone is not enough.
function bindScript() {
  const KEY = 'orca-local-entry-bind'
  const HEADER = 'x-orca-entry-bind'
  const value = () => {
    try {
      return localStorage.getItem(KEY)
    } catch {
      return null
    }
  }
  const sameOrigin = (url) => {
    try {
      return new URL(url, location.href).origin === location.origin
    } catch {
      return false
    }
  }
  // The cookie is good but this page has lost its value (site data cleared): sign in again, which replaces the session.
  let resetting = false
  const reset = () => {
    if (resetting || sessionStorage.getItem('orca-bind-reset')) {
      return
    }
    resetting = true
    sessionStorage.setItem('orca-bind-reset', '1')
    location.replace('/orca-sign-in?reauth=1')
  }
  const check = (response) => {
    if (response.status === 401 && response.headers.get('x-orca-bind') === 'required') {
      reset()
    }
    return response
  }
  const nativeFetch = window.fetch
  window.fetch = function (input, init) {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : input.url
    const bind = value()
    if (bind && sameOrigin(url)) {
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined)
      )
      if (!headers.has(HEADER)) {
        headers.set(HEADER, bind)
      }
      if (input instanceof Request && !init) {
        input = new Request(input, { headers })
      } else {
        init = { ...init, headers }
      }
    }
    return nativeFetch.call(this, input, init).then(check)
  }
  const open = XMLHttpRequest.prototype.open
  const send = XMLHttpRequest.prototype.send
  const setHeader = XMLHttpRequest.prototype.setRequestHeader
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__orcaUrl = String(url)
    this.__orcaHas = false
    return open.call(this, method, url, ...rest)
  }
  XMLHttpRequest.prototype.setRequestHeader = function (name, headerValue) {
    if (String(name).toLowerCase() === HEADER) {
      this.__orcaHas = true
    }
    return setHeader.call(this, name, headerValue)
  }
  XMLHttpRequest.prototype.send = function (body) {
    const bind = value()
    if (bind && !this.__orcaHas && sameOrigin(this.__orcaUrl)) {
      try {
        setHeader.call(this, HEADER, bind)
      } catch {
        // Already set or not allowed: the request goes without it and the host answers.
      }
    }
    return send.call(this, body)
  }
}

export const BIND_SCRIPT = `(${bindScript.toString()})()\n`
