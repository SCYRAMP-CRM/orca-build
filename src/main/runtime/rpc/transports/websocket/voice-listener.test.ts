import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

const entry = vi.hoisted(() => ({
  value: null as unknown,
  signedIn: false
}))
vi.mock('./local-entry/local-entry-instance', () => ({ getLocalEntry: () => entry.value }))

const profile = mkdtempSync(join(tmpdir(), 'voice-listener-'))
process.env.ORCA_USER_DATA = profile
writeFileSync(join(profile, 'voice.json'), '{}')
afterAll(() => rmSync(profile, { recursive: true, force: true }))

import { createWebClientListener } from './web-client-listener'
import { findReleaseFile } from './crm-screen/voice-screen'

const fakeEntry = {
  enabled: () => true,
  guard: () => false,
  handles: () => false,
  answersHeld: () => false,
  crmSession: () => (entry.signedIn ? { hash: 'h', bound: true } : null),
  crmOrigin: () => 'http://127.0.0.1',
  onSessionEnded: () => () => {},
  crmSessionAlive: () => true,
  endCrmSession: () => {},
  crmToken: () => null
}
entry.value = fakeEntry

function ask(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((done, fail) => {
    const req = httpRequest({ hostname: '127.0.0.1', port, path }, (res) => {
      let text = ''
      res.on('data', (part) => (text += part))
      res.on('end', () => done({ status: res.statusCode ?? 0, body: text }))
    })
    req.on('error', fail)
    req.end()
  })
}

describe('the server’s web listener answers /orca-voice', () => {
  it('finds the release’s own route and runner next to the server’s files (here the source tree)', async () => {
    const here = join(process.cwd(), 'src/main/runtime/rpc/transports/websocket/crm-screen')
    expect(await findReleaseFile(here, ['config', 'voice-layer'], 'voice-route.mjs')).toMatch(
      /voice-route\.mjs$/
    )
    expect(await findReleaseFile(here, ['config', 'voice-layer'], 'runner.mjs')).toMatch(
      /runner\.mjs$/
    )
    expect(await findReleaseFile(here, ['config', 'nowhere'], 'x.mjs')).toBeNull()
  })

  it('refuses a signed-out visitor, says voice is there for the signed-in one, and starts nothing by being asked', async () => {
    const listener = createWebClientListener(undefined)
    const server = createServer(listener)
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as { port: number }).port
    try {
      entry.signedIn = false
      expect(JSON.parse((await ask(port, '/orca-voice/status')).body)).toEqual({ voice: false })
      expect((await ask(port, '/orca-voice/api/options')).status).toBe(401)
      entry.signedIn = true
      expect(JSON.parse((await ask(port, '/orca-voice/status')).body)).toMatchObject({
        voice: true
      })
    } finally {
      listener.close()
      await new Promise((done) => server.close(done))
    }
  })

  it('asks about a held sign-in for a screen’s call, and answers nothing else when it says so', async () => {
    const asked: [string, boolean][] = []
    entry.value = {
      ...fakeEntry,
      answersHeld: async (
        request: { url?: string },
        response: { writeHead: (status: number) => { end: () => void } },
        isScreenCall: () => Promise<boolean>
      ) => {
        const screen = await isScreenCall()
        asked.push([request.url ?? '', screen])
        if (screen) {
          response.writeHead(503).end()
        }
        return screen
      }
    }
    const server = createServer(createWebClientListener(undefined))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a server listening on a TCP port answers with an address object.
    const { port } = server.address() as { port: number }
    expect((await ask(port, '/orca-voice/status')).status).toBe(503)
    expect((await ask(port, '/web-index.html')).status).not.toBe(503)
    expect(asked).toEqual([
      ['/orca-voice/status', true],
      ['/web-index.html', false]
    ])
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
    entry.value = fakeEntry
  })
})
