// The page a person with a gift sees at /accounts (the owner gets the web app instead). One self-contained page: no outside file,
// no framework, a nonce on its own style and script, text put on the page only with textContent. The look of the rest: Space Grotesk
// (the two font files are served by this same server, no outside request), the same grays, no decoration.

import { brandText } from '../../shared/app-brand/app-brand'

export const GUEST_PAGE_SCRIPT = String.raw`
(() => {
  'use strict'
  const BASE = '/orca-accounts'
  const $ = (id) => document.getElementById(id)
  const el = (tag, cls, text) => {
    const node = document.createElement(tag)
    if (cls) node.className = cls
    if (text !== undefined) node.textContent = text
    return node
  }
  const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild) }
  const shown = new Map()

  async function api(method, path, body) {
    const response = await fetch(BASE + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: Object.assign({ Accept: 'application/json', 'X-Orca-Guest': '1' }, body === undefined ? {} : { 'Content-Type': 'application/json' }),
      body: body === undefined ? undefined : JSON.stringify(body)
    })
    let json = null
    try { json = await response.json() } catch (e) { json = null }
    if (!response.ok) {
      const error = new Error((json && json.message) || 'Something went wrong.')
      error.status = response.status
      error.code = json && json.code
      throw error
    }
    return json
  }

  function formatEnv(entries) {
    const lines = entries.map((entry) => {
      const value = entry.value
      const plain = value === '' || !(/[\s#"'\\$\x60]/.test(value) || value !== value.trim())
      if (plain) return entry.name + '=' + value
      const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
      return entry.name + '="' + escaped + '"'
    })
    return lines.length === 0 ? '' : lines.join('\n') + '\n'
  }
  window.__formatEnv = formatEnv

  function when(iso) {
    const ms = new Date(iso).getTime() - Date.now()
    if (!(ms > 0)) return 'ended'
    const hours = Math.floor(ms / 3600000)
    if (hours < 1) return 'ends in less than an hour'
    if (hours < 48) return 'ends in ' + hours + ' hour' + (hours === 1 ? '' : 's')
    return 'ends in ' + Math.floor(hours / 24) + ' days'
  }

  function say(text) {
    const box = $('notice')
    box.textContent = text || ''
    box.hidden = !text
  }

  function showSignIn(note) {
    $('signed-in').hidden = true
    $('sign-in').hidden = false
    say(note || '')
  }

  async function copyText(text, button) {
    try {
      await navigator.clipboard.writeText(text)
      button.textContent = 'Copied'
    } catch (e) {
      button.textContent = 'Could not copy'
    }
    setTimeout(() => { button.textContent = button.dataset.label }, 1800)
  }

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const link = document.createElement('a')
    link.href = url
    link.download = name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  function button(label, onClick, cls) {
    const node = el('button', cls || 'btn', label)
    node.type = 'button'
    node.dataset.label = label
    node.addEventListener('click', onClick)
    return node
  }

  function renderSet(gift, set) {
    const card = el('section', 'card')
    card.appendChild(el('h3', null, set.name))
    const names = el('ul', 'names')
    const valueBox = el('div', 'values')
    const redraw = () => {
      clear(names)
      const entries = shown.get(set.id)
      for (const v of set.variables) {
        const item = el('li')
        item.appendChild(el('span', 'name', v.name))
        const value = entries && entries.find((e) => e.name === v.name)
        item.appendChild(el('code', 'value', value ? value.value : '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'))
        names.appendChild(item)
      }
      if (set.variables.length === 0) names.appendChild(el('li', 'muted', 'No variables in this set.'))
    }
    redraw()
    const row = el('div', 'row')
    let timer = null
    const hide = () => { shown.delete(set.id); clearTimeout(timer); redraw(); toggle.textContent = 'Show values'; toggle.dataset.label = 'Show values'; copyAll.disabled = true; file.disabled = true }
    const toggle = button('Show values', async () => {
      if (shown.has(set.id)) return hide()
      try {
        const answer = await api('POST', '/mine/' + gift.id + '/reveal', { subsetId: set.id })
        shown.set(set.id, answer.entries)
        redraw()
        toggle.textContent = 'Hide values'
        toggle.dataset.label = 'Hide values'
        copyAll.disabled = false
        file.disabled = false
        clearTimeout(timer)
        timer = setTimeout(hide, 60000)
        say('')
      } catch (e) {
        say(e.code === 'not_found' ? 'This is no longer available to you.' : e.message)
      }
    })
    const copyAll = button('Copy all', () => copyText(formatEnv(shown.get(set.id) || []), copyAll))
    const file = button('Download .env', () => download(set.name.replace(/[^A-Za-z0-9_.-]+/g, '-') + '.env', formatEnv(shown.get(set.id) || [])))
    copyAll.disabled = true
    file.disabled = true
    row.append(toggle, copyAll, file)
    card.append(names, row, valueBox)
    return card
  }

  async function openGift(summary, slot) {
    clear(slot)
    try {
      const gift = await api('POST', '/mine/' + summary.id + '/open', {})
      slot.appendChild(el('p', 'muted', 'Read only.'))
      if (gift.links.length) {
        const links = el('ul', 'links')
        for (const link of gift.links) {
          const item = el('li')
          const a = el('a', null, link.label)
          a.href = link.url
          a.target = '_blank'
          a.rel = 'noopener noreferrer'
          item.append(a, el('span', 'muted', ' ' + link.url))
          links.appendChild(item)
        }
        slot.appendChild(links)
      }
      const words = { be: 'Backend', fe: 'Frontend', deployment: 'Deployment', database: 'Database' }
      for (const section of ['be', 'fe', 'deployment', 'database']) {
        const note = (gift.sections[section] || '').trim()
        if (note) {
          slot.appendChild(el('h3', null, words[section]))
          slot.appendChild(el('pre', 'steps', note))
        }
      }
      for (const set of gift.sets) slot.appendChild(renderSet(gift, set))
    } catch (e) {
      slot.appendChild(el('p', 'muted', e.code === 'not_found' ? 'This is no longer available to you.' : e.message))
    }
  }

  async function showGifts(personName) {
    $('signed-in').hidden = false
    $('sign-in').hidden = true
    $('who').textContent = personName
    const list = $('gifts')
    clear(list)
    let gifts = []
    try { gifts = (await api('GET', '/mine')).gifts } catch (e) { say(e.message); return }
    if (gifts.length === 0) {
      list.appendChild(el('p', 'muted', 'Nothing has been given to you right now.'))
      return
    }
    for (const gift of gifts) {
      const box = el('article', 'gift')
      const head = el('div', 'row')
      head.appendChild(el('h2', null, gift.codebaseName + (gift.setNames.length ? ' \u00b7 ' + gift.setNames.join(', ') : '')))
      head.appendChild(el('span', 'muted', when(gift.expiresAt)))
      const slot = el('div', 'slot')
      const open = button('Open', () => { open.hidden = true; void openGift(gift, slot) })
      head.appendChild(open)
      box.append(head, slot)
      list.appendChild(box)
    }
  }

  async function start() {
    try {
      const status = await api('GET', '/status')
      if (status.role === 'guest') return showGifts(status.personName)
      if (status.role === 'owner') { location.replace('/'); return }
      showSignIn('')
    } catch (e) {
      showSignIn('')
    }
  }

  $('sign-in-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const username = $('username').value.trim()
    const password = $('password').value
    if (!username || !password) return say('Type your CRM name and password.')
    $('go').disabled = true
    try {
      const answer = await api('POST', '/guest/sign-in', { username, password })
      $('password').value = ''
      say('')
      await showGifts(answer.personName)
    } catch (e) {
      say(e.status === 429 ? 'Too many tries. Wait a few minutes.' : e.code === 'not_allowed' ? e.message : 'That name and password were not accepted.')
    } finally {
      $('go').disabled = false
    }
  })

  $('out').addEventListener('click', async () => {
    shown.clear()
    try { await api('POST', '/guest/sign-out', {}) } catch (e) { /* the session ends by itself */ }
    showSignIn('You are signed out.')
  })
  window.addEventListener('pagehide', () => shown.clear())
  void start()
})()
`

const STYLE = `
@font-face { font-family:"Space Grotesk"; font-style:normal; font-display:swap; font-weight:300 700; src:url(/assets/guest-space-grotesk-latin-ext.woff2) format("woff2"); unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF }
@font-face { font-family:"Space Grotesk"; font-style:normal; font-display:swap; font-weight:300 700; src:url(/assets/guest-space-grotesk-latin.woff2) format("woff2"); unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD }
:root { color-scheme: light dark; --bg:#fff; --fg:#1c1c1c; --muted:#6b6b6b; --line:#d9d9d9; --card:#f4f4f4; --btn:#1c1c1c; --btnfg:#fff }
@media (prefers-color-scheme: dark) { :root { --bg:#161616; --fg:#e6e6e6; --muted:#9b9b9b; --line:#3d3d3d; --card:#2a2a2a; --btn:#e6e6e6; --btnfg:#161616 } }
* { box-sizing: border-box }
body { margin:0; background:var(--bg); color:var(--fg); font-family:"Space Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif; line-height:1.5 }
main { max-width:760px; margin:0 auto; padding:24px 16px 64px }
h1 { font-size:22px; margin:0 0 4px } h2 { font-size:18px; margin:0; flex:1 } h3 { font-size:15px; margin:16px 0 6px }
.muted { color:var(--muted); font-size:14px }
.row { display:flex; gap:8px; align-items:center; flex-wrap:wrap }
.btn { font:inherit; font-size:14px; padding:8px 14px; min-height:40px; border:1px solid var(--line); background:var(--bg); color:var(--fg); border-radius:6px; cursor:pointer }
.btn:disabled { opacity:.45; cursor:default }
.btn.primary { background:var(--btn); color:var(--btnfg); border-color:var(--btn) }
.gift { border:1px solid var(--line); border-radius:8px; padding:14px; margin:14px 0 }
.card { background:var(--card); border-radius:6px; padding:12px; margin:10px 0 }
.names { list-style:none; margin:8px 0; padding:0 }
.names li { display:flex; gap:12px; padding:6px 0; border-bottom:1px solid var(--line); flex-wrap:wrap }
.names .name { min-width:140px; font-weight:600; overflow-wrap:anywhere }
.value { font-family:ui-monospace,Consolas,monospace; font-size:13px; overflow-wrap:anywhere; white-space:pre-wrap; flex:1; min-width:0 }
.steps { white-space:pre-wrap; font-family:inherit; margin:0; background:var(--card); padding:12px; border-radius:6px; overflow-wrap:anywhere }
.links { padding-left:18px } .links a { color:var(--fg) }
input { font:inherit; width:100%; min-height:42px; padding:8px 10px; border:1px solid var(--line); border-radius:6px; background:var(--bg); color:var(--fg); margin:4px 0 12px }
label { font-size:14px; color:var(--muted) }
#notice { border:1px solid var(--line); background:var(--card); border-radius:6px; padding:10px 12px; margin:12px 0; font-size:14px }
footer { margin-top:32px; font-size:13px; color:var(--muted) }
`

export function guestPage(nonce: string): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Accounts</title>
<style nonce="${nonce}">${STYLE}</style></head>
<body><main>
<h1>Accounts</h1>
<div id="notice" role="status" hidden></div>
<section id="sign-in" hidden>
  <p class="muted">Sign in with your CRM name and password to see what was given to you.</p>
  <form id="sign-in-form" autocomplete="on">
    <label for="username">CRM name</label><input id="username" name="username" autocomplete="username" maxlength="256">
    <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" maxlength="1024">
    <button id="go" class="btn primary" type="submit">Sign in</button>
  </form>
  <p class="muted">${brandText('The owner of this computer signs in to Orca itself.')}</p>
</section>
<section id="signed-in" hidden>
  <div class="row"><span class="muted">Given to</span> <strong id="who"></strong> <button id="out" class="btn" type="button">Sign out</button></div>
  <div id="gifts"></div>
</section>
<footer>Read only. If something here is wrong or stops working, ask the person who gave it to you.</footer>
</main>
<script nonce="${nonce}">${GUEST_PAGE_SCRIPT}</script>
</body></html>`
}
