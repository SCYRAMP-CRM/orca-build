import assert from 'node:assert/strict'
import { describe, test } from 'vitest'
import { createBackClose, type BackClose } from './back-close'

// with the router's habit of putting {key, idx} in each entry's state.

function rig(o: { open?: boolean; enabled?: boolean } = {}) {
  type Entry = { state: Record<string, unknown>; href: string }
  const entries: Entry[] = [
    { state: { key: 'default', idx: 0 }, href: '/' },
    { state: { key: 'k1', idx: 1 }, href: '/devices' }
  ]
  let at = 1
  let open = o.open ?? false
  let enabled = o.enabled ?? true
  const queued: number[] = []
  let ctl: BackClose
  let n = 1
  const history = {
    get state() {
      return entries[at].state
    },
    pushState(state: unknown) {
      entries.splice(at + 1)
      entries.push({ state: state as Record<string, unknown>, href: entries[at].href })
      at++
    },
    back() {
      queued.push(-1)
    }
  }
  ctl = createBackClose({
    history,
    href: () => entries[at].href,
    isOpen: () => open,
    close: () => setOpen(false),
    now: () => 0
  })
  function setOpen(v: boolean) {
    if (open === v) return
    open = v
    ctl.sync(open, enabled)
  }
  /** What the browser does for the queued history.back() calls: move, then popstate. */
  function arrive() {
    while (queued.length) {
      queued.shift()
      if (at > 0) {
        at--
        ctl.onPop()
      }
    }
  }
  return {
    entries,
    get at() {
      return at
    },
    get open() {
      return open
    },
    mount: () => ctl.sync(open, enabled),
    jump(i: number) {
      at = i
    },
    setOpen,
    setEnabled(v: boolean) {
      enabled = v
      ctl.sync(open, enabled)
    },
    arrive,
    /** The user presses Back (or the router goes back). */
    userBack() {
      history.back()
      arrive()
    },
    navigate(href: string) {
      entries.splice(at + 1)
      entries.push({ state: { key: `k${++n}`, idx: at + 1 }, href })
      at++
    },
    href: () => entries[at].href,
    marks: () => entries.map((e) => (e.state.__sadOverlay === 1 ? 'M' : '-')).join('')
  }
}

describe('Back closes the overlay', () => {
  test("opening adds one marked copy of the page's entry; Back removes it and closes the overlay, and the page is not left", () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    assert.equal(r.marks(), '--M')
    assert.equal(r.href(), '/devices')
    assert.deepEqual(
      r.entries[2].state,
      { key: 'k1', idx: 1, __sadOverlay: 1 },
      "the router's own fields are kept"
    )
    r.userBack()
    assert.equal(r.open, false)
    assert.equal(r.href(), '/devices', 'still on the page')
    assert.equal(r.at, 1)
    r.arrive()
    assert.equal(r.at, 1, 'nothing else went back')
  })

  test('closed any other way (the cross, Esc, the assistant) the extra entry is taken off, so Back then goes where it always went', () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    r.setOpen(false)
    r.arrive()
    assert.equal(r.at, 1)
    assert.equal(r.open, false)
    r.userBack()
    assert.equal(r.href(), '/', 'the next Back leaves the page, as before')
  })

  test('it can be opened and closed again and again without piling up entries', () => {
    const r = rig()
    r.mount()
    for (let i = 0; i < 4; i++) {
      r.setOpen(true)
      r.setOpen(false)
      r.arrive()
    }
    r.setOpen(true)
    assert.equal(r.marks(), '--M')
  })

  test('opened again before the old entry was taken off: the new one is added once the old is gone, never two', () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    r.setOpen(false)
    r.setOpen(true)
    assert.equal(r.marks(), '--M', 'nothing added yet')
    r.arrive()
    assert.equal(r.marks(), '--M')
    assert.equal(r.at, 2)
    r.userBack()
    assert.equal(r.open, false)
    assert.equal(r.at, 1)
  })

  test('a desk (not a phone-width window): nothing is added, and Back leaves the page as before without closing the overlay', () => {
    const r = rig({ enabled: false })
    r.mount()
    r.setOpen(true)
    assert.equal(r.marks(), '--')
    r.userBack()
    assert.equal(r.open, true)
    assert.equal(r.href(), '/')
  })

  test('after a reload with the overlay open the entry is still there: no second one is added, and Back closes it', () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    // The page reloads: a new controller, the history kept, the overlay still open.
    const again = rig({ open: true })
    again.entries.splice(0, again.entries.length, ...r.entries)
    again.jump(2)
    again.mount()
    assert.equal(again.marks(), '--M', 'no second entry')
    assert.equal(again.at, 2)
    again.userBack()
    assert.equal(again.open, false)
    assert.equal(again.at, 1)
  })

  test('the assistant moves the page while the overlay is open: Back goes back through those pages first and the overlay stays; the cross leaves the old entry alone', () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    r.navigate('/files')
    r.navigate('/chats')
    r.userBack()
    assert.equal(r.href(), '/files')
    assert.equal(r.open, true, 'Back from a page the assistant opened is a page Back')
    r.userBack()
    assert.equal(r.open, true, 'landed on our own entry (the page it was opened on)')
    assert.equal(r.href(), '/devices')
    r.userBack()
    assert.equal(r.open, false)
    assert.equal(r.href(), '/devices')
  })

  test('closed on a page the assistant moved to: no back() (it would leave that page); later, Back over the old entry steps over it', () => {
    const r = rig()
    r.mount()
    r.setOpen(true)
    r.navigate('/files')
    r.setOpen(false)
    r.arrive()
    assert.equal(r.href(), '/files', 'not moved')
    r.userBack()
    assert.equal(
      r.href(),
      '/devices',
      'the old entry (a copy of /devices) is stepped over: one Back lands on /devices, not on a twin of it'
    )
    assert.equal(r.at, 1)
  })
})
