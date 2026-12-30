// Test helpers for the Accounts screen: a real HTTP server with a stand-in for the CRM entry, and a small client.
import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { newRig } from '../../../../../accounts-tabs/pg-test-rig'
import {
  createGuestSessions,
  type GuestSessions
} from '../../../../../accounts-projects/guest-sessions'
import { createAccountsScreen } from './accounts-screen'

export type FakeEntry = {
  ownerSignedIn: boolean
  bound: boolean
  /** Giving a setup to a person is switched on. */
  giftsOn: boolean
  /** username -> [password, userId, displayName, isOwner] */
  crmPeople: Record<string, [string, string, string, boolean?]>
}

export const MEMBERS = [
  { userId: 'u-ann', username: 'ann', fullName: 'Ann Made-Up', email: 'ann@example.invalid' },
  { userId: 'u-bob', username: 'bob', fullName: 'Bob Made-Up', email: 'bob@example.invalid' },
  { userId: 'person-1', username: 'owner', fullName: 'The Owner', email: 'owner@example.invalid' }
]

export function startHost(
  fake: FakeEntry,
  rig: ReturnType<typeof newRig>,
  guests: GuestSessions = createGuestSessions()
): Promise<{ server: Server; port: number; screen: ReturnType<typeof createAccountsScreen> }> {
  const screen = createAccountsScreen({
    profile: 'unused',
    files: rig.files,
    guests,
    giftsOn: () => fake.giftsOn,
    crmFetch: (async () =>
      new Response(JSON.stringify({ members: MEMBERS }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })) as typeof fetch,
    entry: () => ({
      enabled: async () => true,
      crmOrigin: async () => 'http://127.0.0.1',
      crmSessionAlive: async () => fake.ownerSignedIn,
      endCrmSession: async () => undefined,
      verifyOrgMember: async (username: string, password: string) => {
        const row = fake.crmPeople[username]
        return row && row[0] === password
          ? { userId: row[1], displayName: row[2], isOwner: row[3] === true }
          : null
      },
      // A browser that holds the owner's sign-in cookie sends this marker; a guest's browser does not.
      crmSession: async (request: { headers: Record<string, string | string[] | undefined> }) =>
        fake.ownerSignedIn && request.headers['x-test-owner'] === '1'
          ? {
              hash: 'h',
              token: 't',
              crmUrl: 'http://crm.invalid',
              userId: 'person-1',
              organizationId: 'org-1',
              displayName: 'The Owner',
              bound: fake.bound
            }
          : null
    })
  })
  const server = createServer(async (req, res) => {
    if (await screen.handles(req)) {
      void screen.handle(req, res)
    } else {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: (server.address() as AddressInfo).port, screen })
    )
  )
}

type Json = ReturnType<typeof JSON.parse>

export type Reply = {
  status: number
  json: Json
  headers: Record<string, string | string[] | undefined>
  raw: string
}

export function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const text = body === undefined ? undefined : JSON.stringify(body)
    const req = httpRequest(
      {
        host: '127.0.0.1',
        port,
        method,
        path,
        headers: {
          'x-test-owner': '1',
          ...(text
            ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }
            : {}),
          ...(method !== 'GET' ? { origin: `http://127.0.0.1:${port}` } : {}),
          ...headers
        }
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => chunks.push(c))
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8')
          let json: unknown = null
          try {
            json = JSON.parse(raw)
          } catch {
            // not json
          }
          resolve({ status: res.statusCode ?? 0, json, headers: res.headers, raw })
        })
      }
    )
    req.on('error', reject)
    req.end(text)
  })
}

/** A person's browser: keeps the guest cookie and sends the guest header. */
export function guestClient(port: number) {
  let cookie = ''
  return {
    async send(
      method: string,
      path: string,
      body?: unknown,
      extra: Record<string, string> = {}
    ): Promise<Reply> {
      const reply = await call(port, method, path, body, {
        'x-orca-guest': '1',
        'x-test-owner': '',
        ...(cookie ? { cookie } : {}),
        ...extra
      })
      const set = reply.headers['set-cookie']
      const first = Array.isArray(set) ? set[0] : set
      if (first) {
        const pair = first.split(';')[0]
        cookie = pair.endsWith('=') ? '' : pair
      }
      return reply
    },
    cookie: () => cookie
  }
}
