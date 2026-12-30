import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http, { type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { screenPlaceOf } from '../local-entry/local-entry-hosts'
import { createFilesScreen, type FilesScreen } from './files-screen'

const TOKEN = 'crm-token-value-0123456789'
const BIND = 'b'.repeat(43)
const POLICY = { hosts: [] as string[], strictHosts: false }

let crm: Server
const asked: string[] = []
let crmOrigin = ''

function startCrm(): Promise<void> {
  crm = http.createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    const json = (data: unknown): void => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    const path = new URL(req.url ?? '/', 'http://x').pathname
    if (path === '/v1/org/projects') {
      json({
        total: 1,
        projects: [{ id: 'p1', name: 'Made-up project', canOpen: true, canEditFiles: false }]
      })
    } else if (path === '/v1/org/projects/p1') {
      json({ id: 'p1', organizationId: 'org1', name: 'Made-up project', visibility: 'public' })
    } else if (path === '/v1/org/me') {
      json({ organization: { id: 'org1' }, role: 'staff', userId: 'u1' })
    } else if (path === '/v1/org/hierarchy-access/me') {
      json({ isFullAccess: false, canUpdate: false })
    } else if (path === '/v1/org/file-groups') {
      json({ groups: [] })
    } else if (path === '/v1/org/files') {
      json({
        files: [
          {
            id: 'f1',
            fileName: 'a.txt',
            fileKey: 'k',
            fileUrl: 'https://elsewhere.invalid/x',
            fileType: 'text/plain',
            fileSize: 3,
            source: 'project:p1'
          }
        ]
      })
    } else if (path === '/v1/org/files/f1/raw') {
      res.writeHead(200, { 'content-type': 'text/plain' })
      res.end('abc')
    } else {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolve) => crm.listen(0, '127.0.0.1', resolve))
}

describe('Files page in Build', () => {
  let profile: string
  let server: Server
  let base = ''
  let screen: FilesScreen
  let clock = 0
  const entry = {
    enabled: async () => true,
    crmOrigin: async (request: IncomingMessage) =>
      screenPlaceOf(request.headers.host, POLICY)?.origin ?? null,
    crmSession: async (request: IncomingMessage) =>
      request.headers.cookie?.includes('orca_le_x=yes')
        ? {
            hash: 'h1',
            token: TOKEN,
            crmUrl: crmOrigin,
            userId: 'u1',
            organizationId: 'org1',
            displayName: 'Test Owner',
            bound: request.headers['x-orca-entry-bind'] === BIND
          }
        : null,
    crmSessionAlive: async () => true,
    endCrmSession: async () => {}
  }
  const bound = { cookie: 'orca_le_x=yes', 'x-orca-entry-bind': BIND }
  const settings = (value: unknown): void => {
    writeFileSync(join(profile, 'files-page.json'), JSON.stringify(value))
    clock += 5_000
  }

  beforeAll(async () => {
    await startCrm()
    crmOrigin = `http://127.0.0.1:${(crm.address() as AddressInfo).port}`
    profile = mkdtempSync(join(tmpdir(), 'files-screen-'))
    screen = createFilesScreen({ profile, entry: () => entry, now: () => clock })
    server = http.createServer(async (request, response) => {
      if (await screen.handles(request)) {
        void screen.handle(request, response)
      } else {
        response.writeHead(404).end('not the page')
      }
    })
    await new Promise<void>((resolve) =>
      server.listen(0, '127.0.0.1', () => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
        resolve()
      })
    )
  })
  afterAll(() => {
    screen.close()
    server.close()
    crm.close()
    rmSync(profile, { recursive: true, force: true })
  })
  beforeEach(() => {
    asked.length = 0
  })

  it('answers nothing while the page is off, and also when the switch file is not a valid one only to say so', async () => {
    expect((await fetch(`${base}/orca-files/status`, { headers: bound })).status).toBe(404)
    settings({ show: 'maybe' })
    const bad = await fetch(`${base}/orca-files/status`, { headers: bound })
    expect(bad.status).toBe(404)
    expect((await bad.json()).code).toBe('page_off')
    expect(asked).toEqual([])
  })

  it('serves the signed-in owner with the page switched on, never without the sign-in or the second value', async () => {
    settings({ show: true, allowSaving: false })
    const none = await fetch(`${base}/orca-files/status`)
    expect(none.status).toBe(401)
    expect((await none.json()).code).toBe('sign_in_required')
    const unbound = await fetch(`${base}/orca-files/status`, {
      headers: { cookie: 'orca_le_x=yes' }
    })
    expect(unbound.status).toBe(401)
    expect(unbound.headers.get('x-orca-bind')).toBe('required')
    const ok = await fetch(`${base}/orca-files/status`, { headers: bound })
    expect(await ok.json()).toEqual({ show: true, saving: false })
    const mounts = await (await fetch(`${base}/orca-files/mounts`, { headers: bound })).json()
    expect(mounts.mounts).toEqual([{ name: 'Projects' }])
    const list = await (
      await fetch(`${base}/orca-files/list?mount=Projects`, { headers: bound })
    ).json()
    expect(list.projects).toEqual([{ id: 'p1', name: 'Made-up project', locked: false }])
    expect(JSON.stringify(list)).not.toContain(TOKEN)
  })

  it('refuses every write with saving off, and every delete, rename or move at any time', async () => {
    const put = await fetch(`${base}/orca-files/file?mount=Projects&project=p1&id=f1`, {
      method: 'PUT',
      body: 'x',
      headers: { ...bound, origin: base, 'if-match': `"${'0'.repeat(32)}"` }
    })
    expect(put.status).toBe(403)
    expect((await put.json()).code).toBe('saving_off')
    for (const method of ['DELETE', 'PATCH', 'POST']) {
      for (const path of ['file', 'folder', 'rename', 'move']) {
        const response = await fetch(`${base}/orca-files/${path}?mount=Projects&project=p1&id=f1`, {
          method,
          headers: { ...bound, origin: base }
        })
        expect(response.status).toBe(405)
      }
    }
    expect(asked.filter((line) => !line.startsWith('GET'))).toEqual([])
  })

  it('downloads only with a ticket asked for with the second value', async () => {
    const q = '?mount=Projects&project=p1&id=f1'
    expect(
      (await fetch(`${base}/orca-files/download${q}`, { headers: { cookie: 'orca_le_x=yes' } }))
        .status
    ).toBe(401)
    const { ticket } = await (
      await fetch(`${base}/orca-files/ticket${q}`, { headers: bound })
    ).json()
    const got = await fetch(`${base}/orca-files/download${q}&ticket=${ticket}`, {
      headers: { cookie: 'orca_le_x=yes' }
    })
    expect(got.status).toBe(200)
    // The stored address is not one this server fetches itself, so the CRM's own route supplies the bytes.
    expect(await got.text()).toBe('abc')
    expect(asked.some((line) => line.startsWith('GET /v1/org/files/f1/raw'))).toBe(true)
  })
})
