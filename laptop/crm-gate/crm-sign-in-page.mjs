import { randomBytes } from 'node:crypto'

export const noStore = {
  'Cache-Control': 'no-store',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
}

const ORCA_SIGN_IN_STYLE = [
  ':root{color-scheme:light dark;--bg:#f6f6f4;--card:#fff;--text:#1f2328;--subtle:#535b65;--edge:#d8dbdf;--action:#24292f;--on-action:#fff;--focus:#0969da;--error:#a52125}',
  '@media(prefers-color-scheme:dark){:root{--bg:#141618;--card:#1d2024;--text:#f1f3f5;--subtle:#a8b2bf;--edge:#3d444d;--action:#eceff3;--on-action:#171a1e;--focus:#79b8ff;--error:#ff9a98}}',
  '*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.25rem;background:var(--bg);color:var(--text);font:1rem/1.5 system-ui,sans-serif}',
  'main{width:min(100%,27rem);padding:clamp(1rem,5vw,2rem);background:var(--card);border:1px solid var(--edge);border-radius:1rem}',
  '.brand{display:flex;align-items:center;gap:.65rem;margin-bottom:1.5rem;font-weight:650}.mark{display:grid;place-items:center;width:2.1rem;height:2.1rem;border-radius:.65rem;background:var(--action);color:var(--on-action);font-size:1.05rem}',
  'h1{font-size:1.65rem;line-height:1.2;letter-spacing:-.025em;margin:0 0 .6rem}p{margin:0 0 1rem;color:var(--subtle)}',
  'form{display:grid;gap:1rem;margin-top:1.4rem}.field{display:grid;gap:.3rem}.field label{font-weight:600}.secret{display:flex;gap:.4rem}',
  'input:not([type=checkbox]),button{min-height:2.75rem;border:1px solid var(--edge);border-radius:.5rem;color:var(--text);font:inherit}',
  'input:not([type=checkbox]){width:100%;min-width:0;padding:.55rem .7rem;background:var(--card)}button{padding:.5rem .8rem;background:var(--card);cursor:pointer}button[type=submit]{font-weight:650;background:var(--action);border-color:var(--action);color:var(--on-action)}button:disabled{cursor:wait;opacity:.75}',
  '.remember{display:grid;grid-template-columns:auto 1fr;gap:.55rem;align-items:start}.remember input{width:1.1rem;height:1.1rem;margin:.2rem 0 0;accent-color:var(--focus)}.remember label{font-weight:600}.hint{margin:.1rem 0 0;font-size:.825rem}',
  '[role=alert]{margin:0;color:var(--error);font-weight:550}:focus-visible{outline:.15rem solid var(--focus);outline-offset:.15rem}a{color:var(--focus)}'
].join('')

const ORCA_SIGN_IN_FORM = [
  '<form method="post" action="/orca-sign-in" autocomplete="on">',
  '<div class="field"><label for="crm-user">CRM username or email</label><input id="crm-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="256"></div>',
  '<div class="field"><label for="crm-password">Password</label><div class="secret"><input id="crm-password" name="password" type="password" autocomplete="current-password" required maxlength="1024"><button id="show-password" type="button" aria-label="Show password" aria-pressed="false" aria-controls="crm-password" hidden>Show</button></div></div>',
  '<div class="remember"><input id="remember" name="remember" type="checkbox" value="1" aria-describedby="remember-detail"><div><label for="remember">Remember me</label><p class="hint" id="remember-detail">Stay signed in to this browser for up to 7 days, while your CRM session remains valid.</p></div></div>',
  '<button type="submit">Sign in</button>',
  '</form>'
].join('')

const ORCA_SIGN_IN_SCRIPT = [
  "if (new URLSearchParams(location.search).get('signedOut') === '1') {",
  '  try {',
  "    const channel = new BroadcastChannel('orca-crm-dev-session');",
  "    channel.postMessage({ type: 'logout' });",
  '    channel.close();',
  '  } catch {}',
  "  history.replaceState(history.state, '', location.pathname + location.hash);",
  '}',
  "const form = document.querySelector('form');",
  "const pass = document.getElementById('crm-password');",
  "const show = document.getElementById('show-password');",
  "const submit = form.querySelector('button[type=submit]');",
  "if (location.hash) form.action = '/orca-sign-in' + location.hash;",
  'show.hidden = false;',
  "show.addEventListener('click', () => {",
  "  const visible = pass.type === 'password';",
  "  pass.type = visible ? 'text' : 'password';",
  "  show.setAttribute('aria-pressed', String(visible));",
  "  show.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');",
  "  show.textContent = visible ? 'Hide' : 'Show';",
  '});',
  "form.addEventListener('submit', () => {",
  "  form.setAttribute('aria-busy', 'true');",
  '  submit.disabled = true;',
  "  submit.textContent = 'Signing in…';",
  '});',
  "window.addEventListener('pageshow', () => {",
  "  form.removeAttribute('aria-busy');",
  '  submit.disabled = false;',
  "  submit.textContent = 'Sign in';",
  '});'
].join('\n')

const escapeHtml = (value) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]
  )

function htmlPage(title, detail, body, status, response, method = 'GET', script = '') {
  const nonce = randomBytes(16).toString('base64')
  const style = ORCA_SIGN_IN_STYLE
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style nonce="${nonce}">${style}</style></head><body><main><div class="brand"><span class="mark" aria-hidden="true">O</span>Orca</div><h1>${title}</h1><p>${detail}</p>${body}</main>${script ? `<script nonce="${nonce}">${script}</script>` : ''}</body></html>`
  response.writeHead(status, {
    ...noStore,
    'Referrer-Policy': 'same-origin',
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src ${script ? `'nonce-${nonce}'` : "'none'"}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    'X-Frame-Options': 'DENY'
  })
  response.end(method === 'HEAD' ? undefined : html)
}

export function loginPage(response, method = 'GET', status = 200, error = '', exitLink) {
  const exit = exitLink
    ? `<p><a href="${escapeHtml(exitLink.href)}">${escapeHtml(exitLink.label)}</a></p>`
    : ''
  const detail = 'Use your existing CRM account to continue to Orca.'
  const alert = error ? `<p role="alert">${escapeHtml(error)}</p>` : ''
  htmlPage(
    'Sign in to Orca',
    detail,
    alert + ORCA_SIGN_IN_FORM + exit,
    status,
    response,
    method,
    ORCA_SIGN_IN_SCRIPT
  )
}

export function temporarilyUnavailable(response, method, status) {
  htmlPage(
    'CRM is temporarily unavailable',
    'Orca will check your existing session when the CRM service responds.',
    '<p><a href="">Try again</a></p>',
    status,
    response,
    method
  )
}

export function sessionPage(response, session, method = 'GET') {
  htmlPage(
    'Orca session',
    `Signed in as ${escapeHtml(session.displayName)}.`,
    `<p>CRM account ID: <code>${escapeHtml(session.userId)}</code></p><p><a href="/orca">Open Orca</a></p><form method="post" action="/orca-sign-out"><button type="submit">Sign out</button></form>`,
    200,
    response,
    method
  )
}
