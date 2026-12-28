import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'
import { createFilesRoutes } from './files-routes.mjs'

const ORIGIN = 'https://dev.example.test'
const BIND = 'b'.repeat(43)
const session = { userId: 'u1', organizationId: 'org1' }

function rig({
  noLength = false,
  canEdit,
  role = 'staff',
  projectOpen = true,
  saving = true,
  show = true,
  visibility = 'private'
}) {
  const calls = []
  const state = { fileUrl: 'https://drive.example/secret-1', stored: [] }
  const gate = {
    current: (s) => s === session,
    track: () => () => {},
    frontendCsrf: async () => 'c'.repeat(64),
    requestFrontend: async (_s, path, options) => {
      calls.push(`${options.method} ${path}`)
      return Response.json({ ok: true })
    },
    requestOrg: async (_s, path) => {
      calls.push(`GET ${path}`)
      const url = new URL(path, 'https://crm.test')
      const json = (data) => Response.json(data)
      if (url.pathname === '/projects') {
        return json({
          total: 1,
          projects: [{ id: 'p1', name: 'P', canOpen: projectOpen, canEditFiles: canEdit }]
        })
      }
      if (url.pathname === '/projects/p1') {
        return projectOpen
          ? json({
              id: 'p1',
              organizationId: 'org1',
              name: 'P',
              visibility,
              scopeLevel: 'company',
              scopeId: 'c1'
            })
          : new Response(null, { status: 403 })
      }
      if (url.pathname === '/me') {
        return json({ organization: { id: 'org1' }, role, userId: 'u1' })
      }
      if (url.pathname === '/hierarchy-access/me') {
        return json({ isFullAccess: false, canUpdate: false })
      }
      if (url.pathname === '/file-groups') {
        return json({ groups: [] })
      }
      if (url.pathname === '/files') {
        return json({
          files: [
            {
              id: 'f1',
              fileName: 'a.txt',
              fileKey: 'secret/key',
              fileUrl: state.fileUrl,
              fileType: 'text/plain',
              fileSize: 3,
              source: 'project:p1'
            }
          ]
        })
      }
      if (url.pathname === '/files/f1/versions') {
        return json({ versions: [] })
      }
      if (url.pathname === '/files/f1/raw') {
        return new Response('abcdefghij', noLength ? {} : { headers: { 'content-length': '10' } })
      }
      return new Response(null, { status: 404 })
    }
  }
  const store = {
    holds: () => false,
    open: async () => new Response('x'),
    put: async () => (state.stored.push(1), { key: 'k', url: 'https://u/1' })
  }
  const handle = createFilesRoutes({
    gate,
    publicOrigin: ORIGIN,
    mapping: () => ({
      state: 'ok',
      mounts: [{ name: 'Projects', source: 'crm-projects' }],
      problems: []
    }),
    store,
    settings: () => ({ show, saving: show && saving })
  })
  const server = createServer(
    (req, res) => void handle(req, res, session).then((done) => done || res.writeHead(404).end())
  )
  return { calls, state, server }
}

async function run(options, work) {
  const { calls, state, server } = rig(options)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    await work({ base, calls, state })
  } finally {
    server.close()
  }
}
const q = '?mount=Projects&project=p1&id=f1'
const write = (base, headers = {}) =>
  fetch(`${base}/orca-files/file${q}`, {
    method: 'PUT',
    body: 'new',
    headers: {
      origin: ORIGIN,
      'x-orca-entry-bind': BIND,
      'if-match': `"${'0'.repeat(32)}"`,
      ...headers
    }
  })

test('Only reads and one new-version write exist: other methods are refused before the CRM is asked anything', async () => {
  await run({ canEdit: true }, async ({ base, calls }) => {
    for (const method of ['DELETE', 'PATCH', 'POST']) {
      for (const path of [
        `/orca-files/file${q}`,
        `/orca-files/folder${q}`,
        `/orca-files/rename${q}`,
        `/orca-files/move${q}`
      ]) {
        const response = await fetch(base + path, {
          method,
          body: method === 'DELETE' ? undefined : '{}',
          headers: { origin: ORIGIN }
        })
        assert.equal(response.status, 405)
      }
    }
    assert.equal(
      (
        await fetch(`${base}/orca-files/list${q}`, {
          method: 'PUT',
          body: 'x',
          headers: { origin: ORIGIN, 'x-orca-entry-bind': BIND }
        })
      ).status,
      405
    )
    assert.deepEqual(calls, [])
  })
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8')
  const crm = read('files-crm.mjs')
  assert.deepEqual(crm.match(/method:\s*'\w+'/g), ["method: 'POST'"])
  assert.deepEqual(crm.match(/\/v1\/org\/[^`'"]+/g), ['/v1/org/files/${need(fileId)}/version'])
  const rest = ['files-routes.mjs', 'files-projects.mjs'].map(read).join('\n')
  assert.doesNotMatch(rest, /requestFrontend|\b(DELETE|PATCH)\b/)
  assert.doesNotMatch(
    crm + rest,
    /\/(rename|disable|restore|overwrite|move|client-visible)\b|files\/\$\{[^}]*\}\/group/
  )
})

test('Saving needs the right, the page origin and the second value; the CRM is asked first, and a refusal writes nothing', async () => {
  await run({ canEdit: false }, async ({ base, calls, state }) => {
    const refused = await write(base)
    assert.equal(refused.status, 403)
    assert.equal(state.stored.length, 0)
    assert.ok(!calls.some((c) => c.startsWith('POST')))
  })
  await run({ canEdit: true }, async ({ base, calls, state }) => {
    assert.equal((await write(base, { origin: 'https://evil.example' })).status, 403)
    assert.equal((await write(base, { origin: '' })).status, 403)
    assert.equal((await write(base, { 'x-orca-entry-bind': '' })).status, 401)
    assert.equal((await write(base, { 'x-orca-entry-bind': 'short' })).status, 401)
    assert.equal((await write(base, { 'sec-fetch-site': 'cross-site' })).status, 403)
    assert.equal(calls.length, 0)
    const stale = await write(base)
    assert.equal(stale.status, 409)
    assert.equal((await stale.json()).code, 'changed')
    assert.equal(state.stored.length, 0)
    assert.ok(!calls.some((c) => c.startsWith('POST')))
  })
})

test('The page never learns where the CRM keeps a file', async () => {
  await run({ canEdit: true }, async ({ base }) => {
    const texts = []
    for (const action of [
      'list?mount=Projects&project=p1',
      `file${q}`,
      `text${q}`,
      `versions${q}`
    ]) {
      texts.push(
        await (await fetch(`${base}/orca-files/${action}`, { headers: { origin: ORIGIN } })).text()
      )
    }
    assert.doesNotMatch(texts.join(''), /secret|drive\.example|fileUrl|fileKey/)
  })
})

test('With saving off the server refuses every write before it asks the CRM anything, and says so on the page data', async () => {
  await run({ canEdit: true, saving: false }, async ({ base, calls, state }) => {
    const refused = await write(base)
    assert.equal(refused.status, 403)
    assert.equal((await refused.json()).code, 'saving_off')
    assert.equal(state.stored.length, 0)
    assert.deepEqual(calls, [])
    const info = await (
      await fetch(`${base}/orca-files/file${q}`, { headers: { origin: ORIGIN } })
    ).json()
    assert.equal(info.canEdit, false)
    assert.equal(info.saving, false)
  })
})

test('With the page off nothing answers, not even a read', async () => {
  await run({ canEdit: true, show: false }, async ({ base, calls }) => {
    for (const path of ['mounts', 'status', `file${q}`, `list${q}`]) {
      const response = await fetch(`${base}/orca-files/${path}`, { headers: { origin: ORIGIN } })
      assert.equal(response.status, 404)
      assert.equal((await response.json()).code, 'page_off')
    }
    assert.equal((await write(base)).status, 404)
    assert.deepEqual(calls, [])
  })
})

test('A person the CRM does not let open the project reads nothing and changes nothing', async () => {
  await run({ canEdit: false, projectOpen: false }, async ({ base, calls, state }) => {
    for (const path of [
      `file${q}`,
      `text${q}`,
      `versions${q}`,
      `ticket${q}`,
      'list?mount=Projects&project=p1'
    ]) {
      assert.equal(
        (
          await fetch(`${base}/orca-files/${path}`, {
            headers: { origin: ORIGIN, 'x-orca-entry-bind': BIND }
          })
        ).status,
        403
      )
    }
    assert.equal((await write(base)).status, 403)
    assert.equal(state.stored.length, 0)
    assert.ok(!calls.some((c) => c.includes('/files')))
  })
})

test('Who may change: open-to-everyone projects for staff, never for a client seat, never for a closed project without a right', async () => {
  const may = async (options) => {
    let canEdit
    await run(options, async ({ base }) => {
      canEdit = (
        await (await fetch(`${base}/orca-files/file${q}`, { headers: { origin: ORIGIN } })).json()
      ).canEdit
    })
    return canEdit
  }
  assert.equal(await may({ canEdit: false, visibility: 'private' }), false)
  assert.equal(await may({ canEdit: false, visibility: 'public' }), true)
  assert.equal(await may({ canEdit: false, visibility: 'public', role: 'client' }), false)
  assert.equal(await may({ canEdit: true, role: 'client' }), false)
  assert.equal(await may({ canEdit: true }), true)
})

test('A download needs a ticket asked for with the second value, for that file and version only', async () => {
  await run({ canEdit: true }, async ({ base }) => {
    const headers = { origin: ORIGIN }
    // no ticket, no second value for the ticket, and a made-up ticket: refused
    assert.equal((await fetch(`${base}/orca-files/download${q}`, { headers })).status, 401)
    assert.equal((await fetch(`${base}/orca-files/ticket${q}`, { headers })).status, 401)
    assert.equal(
      (await fetch(`${base}/orca-files/download${q}&ticket=nope`, { headers })).status,
      401
    )
    const asked = await fetch(`${base}/orca-files/ticket${q}`, {
      headers: { ...headers, 'x-orca-entry-bind': BIND }
    })
    assert.equal(asked.status, 200)
    const { ticket } = await asked.json()
    // another version: refused
    assert.equal(
      (await fetch(`${base}/orca-files/download${q}&version=2&ticket=${ticket}`, { headers }))
        .status,
      401
    )
    // the same ticket still serves the file it was asked for (it is not spent by a wrong try)
    assert.equal(
      (await fetch(`${base}/orca-files/download${q}&ticket=${ticket}`, { headers })).status,
      200
    )
    const again = (
      await (
        await fetch(`${base}/orca-files/ticket${q}`, {
          headers: { ...headers, 'x-orca-entry-bind': BIND }
        })
      ).json()
    ).ticket
    const ok = await fetch(`${base}/orca-files/download${q}&ticket=${again}`, { headers })
    assert.equal(ok.status, 200)
    assert.equal(await ok.text(), 'abcdefghij')
    assert.equal(ok.headers.get('content-length'), '10')
    // sent as the file's own type, so a phone's downloader keeps the extension (it renames a .txt sent as an octet stream to .bin)
    assert.equal(ok.headers.get('content-type'), 'text/plain')
    assert.match(ok.headers.get('content-security-policy'), /sandbox/)
    assert.equal(ok.headers.get('accept-ranges'), 'bytes')
    assert.match(ok.headers.get('content-disposition'), /^attachment; filename\*=UTF-8''a\.txt$/)
    // the phone's system downloader asks again with the same link: it works again, and with a range
    const second = await fetch(`${base}/orca-files/download${q}&ticket=${again}`, { headers })
    assert.equal(second.status, 200)
    assert.equal(await second.text(), 'abcdefghij')
    // but not for another file or another version, nor for another sign-in's ticket
    assert.equal(
      (
        await fetch(`${base}/orca-files/download${q.replace('id=f1', 'id=f2')}&ticket=${again}`, {
          headers
        })
      ).status,
      401
    )
    assert.equal(
      (await fetch(`${base}/orca-files/download${q}&version=3&ticket=${again}`, { headers }))
        .status,
      401
    )
  })
})

test('A ticket serves many requests for a few minutes, then no more than 100', async () => {
  await run({ canEdit: true }, async ({ base }) => {
    const headers = { origin: ORIGIN }
    const { ticket } = await (
      await fetch(`${base}/orca-files/ticket${q}`, {
        headers: { ...headers, 'x-orca-entry-bind': BIND }
      })
    ).json()
    let last = 0
    for (let n = 0; n < 101; n += 1) {
      const r = await fetch(`${base}/orca-files/download${q}&ticket=${ticket}`, { headers })
      await r.arrayBuffer()
      last = r.status
      if (n < 100) {
        assert.equal(r.status, 200)
      }
    }
    assert.equal(last, 401)
  })
})

test('A range is answered with exactly the bytes asked for (resume), and an impossible one with 416', async () => {
  await run({ canEdit: true }, async ({ base }) => {
    const headers = { origin: ORIGIN }
    const { ticket } = await (
      await fetch(`${base}/orca-files/ticket${q}`, {
        headers: { ...headers, 'x-orca-entry-bind': BIND }
      })
    ).json()
    const url = `${base}/orca-files/download${q}&ticket=${ticket}`
    const ask = async (range) => {
      const r = await fetch(url, { headers: { ...headers, range } })
      return { r, text: await r.text() }
    }
    let got = await ask('bytes=2-5')
    assert.deepEqual(
      [got.r.status, got.text, got.r.headers.get('content-range')],
      [206, 'cdef', 'bytes 2-5/10']
    )
    assert.equal(got.r.headers.get('content-length'), '4')
    got = await ask('bytes=7-')
    assert.deepEqual(
      [got.r.status, got.text, got.r.headers.get('content-range')],
      [206, 'hij', 'bytes 7-9/10']
    )
    got = await ask('bytes=-3')
    assert.deepEqual(
      [got.r.status, got.text, got.r.headers.get('content-range')],
      [206, 'hij', 'bytes 7-9/10']
    )
    got = await ask('bytes=0-99')
    assert.deepEqual([got.r.status, got.text], [206, 'abcdefghij'])
    got = await ask('bytes=20-30')
    assert.equal(got.r.status, 416)
    assert.equal(got.r.headers.get('content-range'), 'bytes */10')
    // several ranges are not served as parts: the whole file comes
    got = await ask('bytes=0-1,4-5')
    assert.deepEqual([got.r.status, got.text], [200, 'abcdefghij'])
  })
})

test('A copy that cannot be reached is said when the ticket is asked for, not saved as an error file', async () => {
  await run({ canEdit: true }, async ({ base }) => {
    const headers = { origin: ORIGIN, 'x-orca-entry-bind': BIND }
    const missing = await fetch(`${base}/orca-files/ticket${q}&version=9`, { headers })
    assert.equal(missing.status, 404)
    assert.equal((await missing.json()).code, 'not_found')
    assert.equal(
      (await fetch(`${base}/orca-files/ticket${q}&version=current`, { headers })).status,
      200
    )
  })
})

test('A copy of unknown length is streamed whole, never with a length of 0', async () => {
  await run({ canEdit: true, noLength: true }, async ({ base }) => {
    const headers = { origin: ORIGIN }
    const { ticket } = await (
      await fetch(`${base}/orca-files/ticket${q}`, {
        headers: { ...headers, 'x-orca-entry-bind': BIND }
      })
    ).json()
    const r = await fetch(`${base}/orca-files/download${q}&ticket=${ticket}`, { headers })
    assert.equal(r.status, 200)
    assert.equal(await r.text(), 'abcdefghij')
    assert.notEqual(r.headers.get('content-length'), '0')
    const part = await fetch(`${base}/orca-files/download${q}&ticket=${ticket}`, {
      headers: { ...headers, range: 'bytes=2-3' }
    })
    assert.equal(part.status, 200)
    assert.equal(await part.text(), 'abcdefghij')
  })
})
