import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

/** A stand-in for the CRM's sign-in and chat-name routes, following its permission rules: a list and
 *  a new computer key need that person's session (and, to write, the CSRF pair); names are sent only
 *  with a computer's key; one computer has one live key per person. Made-up accounts only. */

type Person = { username: string; password: string; fullName: string; token: string }
type Key = { id: string; secret: string; person: string; deviceId: string | null; name: string }
type Chat = { person: string; deviceId: string; chatName: string; [field: string]: unknown }

export type StandInCrm = Awaited<ReturnType<typeof startStandInCrm>>

export async function startStandInCrm() {
  let people: Person[] = []
  let keys: Key[] = []
  let chats: Chat[] = []
  let csrfTokens: string[] = []
  const held = new Map<string, Promise<void>>()
  const overrides = { login: 200, list: 200, computers: 200, computer: 200 }
  const requests: { method: string; path: string; body: string }[] = []

  const keysOf = (person: string): Key[] => keys.filter((key) => key.person === person)
  const everything = (person: string) => {
    const computers = keysOf(person).filter((key) => key.deviceId)
    return {
      computers: computers.map((key) => ({
        id: key.id,
        deviceId: key.deviceId,
        name: key.name,
        lastSyncAt: null
      })),
      chats: chats
        .filter((chat) => chat.person === person)
        .map(({ person: _person, ...chat }) => ({
          ...chat,
          computerName: computers.find((key) => key.deviceId === chat.deviceId)?.name ?? '?'
        }))
    }
  }
  const newKey = (person: string): string => {
    const key = { id: randomUUID(), secret: randomUUID(), person, deviceId: null, name: '' }
    keys.push(key)
    return `${key.id}.${key.secret}`
  }
  const removeKey = (key: Key): void => {
    keys = keys.filter((other) => other !== key)
    chats = chats.filter((chat) => chat.person !== key.person || chat.deviceId !== key.deviceId)
  }

  function answer(res: ServerResponse, status: number, body: unknown, cookie?: string): void {
    res
      .writeHead(status, {
        'content-type': 'application/json',
        ...(cookie ? { 'set-cookie': cookie } : {})
      })
      .end(JSON.stringify(body))
  }
  const sessionOf = (req: IncomingMessage): Person | undefined => {
    const token = /(?:^|; )crm_token=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
    return people.find((person) => person.token === token)
  }
  const csrfHolds = (req: IncomingMessage): boolean => {
    const cookie = /(?:^|; )crm_csrf=([^;]+)/.exec(req.headers.cookie ?? '')?.[1]
    return Boolean(cookie) && cookie === req.headers['x-csrf-token']
  }

  function handle(req: IncomingMessage, res: ServerResponse, text: string): void {
    const route = `${req.method} ${req.url}`
    if (route === 'POST /v1/auth/login') {
      const { username, password } = JSON.parse(text)
      const person = people.find((p) => p.username === username && p.password === password)
      if (overrides.login !== 200 || !person) {
        answer(res, overrides.login === 200 ? 401 : overrides.login, { error: 'no' })
        return
      }
      const cookie = `crm_token=${person.token}; Path=/; HttpOnly`
      answer(res, 200, { user: { fullName: person.fullName } }, cookie)
      return
    }
    if (route === 'GET /v1/auth/csrf-token') {
      const token = randomUUID()
      csrfTokens.push(token)
      answer(res, 200, { csrfToken: token }, `crm_csrf=${token}; Path=/`)
      return
    }
    if (req.url === '/v1/orca-computer/chat-names') {
      const auth = /^Orca-Computer ([^.]+)\.(.+)$/.exec(req.headers.authorization ?? '')
      const key = keys.find((k) => k.id === auth?.[1] && k.secret === auth?.[2])
      if (overrides.computer !== 200) {
        answer(res, overrides.computer, { error: 'no' })
        return
      }
      if (!key) {
        answer(res, 401, { error: 'no longer connected' })
        return
      }
      if (req.method === 'DELETE') {
        removeKey(key)
        answer(res, 200, { ok: true })
        return
      }
      const body = JSON.parse(text)
      if (key.deviceId && key.deviceId !== body.deviceId) {
        answer(res, 409, { error: 'another computer' })
        return
      }
      if (!key.deviceId) {
        keys = keys.filter(
          (other) =>
            other === key || other.person !== key.person || other.deviceId !== body.deviceId
        )
      }
      key.deviceId = body.deviceId
      key.name = body.computerName
      chats = chats.filter((c) => c.person !== key.person || c.deviceId !== body.deviceId)
      chats.push(
        ...body.chats.map((chat: Record<string, unknown>) => ({
          ...chat,
          person: key.person,
          deviceId: body.deviceId
        }))
      )
      answer(res, 200, everything(key.person))
      return
    }
    const person = sessionOf(req)
    if (!person) {
      answer(res, 401, { error: 'Not authenticated' })
      return
    }
    if (route === 'GET /v1/org/orca/chat-names') {
      if (overrides.list !== 200) {
        answer(res, overrides.list, { error: 'no' })
        return
      }
      answer(res, 200, everything(person.username))
      return
    }
    if (route === 'POST /v1/org/orca/chat-names/computers') {
      if (!csrfHolds(req)) {
        answer(res, 403, { error: 'Invalid CSRF token' })
        return
      }
      if (overrides.computers !== 200) {
        answer(res, overrides.computers, { error: 'no' })
        return
      }
      answer(res, 201, { code: newKey(person.username), expiresAt: null })
      return
    }
    answer(res, 404, { error: 'no such route' })
  }

  const server = createServer((req, res) => {
    let text = ''
    req.on('data', (chunk) => (text += chunk))
    req.on('end', async () => {
      requests.push({ method: req.method!, path: req.url!, body: text })
      await held.get(`${req.method} ${req.url}`)
      handle(req, res, text)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    requests,
    close: (): void => {
      server.close()
    },
    reset(): void {
      people = []
      keys = []
      chats = []
      csrfTokens = []
      held.clear()
      requests.length = 0
      Object.assign(overrides, { login: 200, list: 200, computers: 200, computer: 200 })
    },
    addPerson(username: string, password: string, fullName: string): void {
      people.push({ username, password, fullName, token: `session-${randomUUID()}` })
    },
    /** A one-time code as the CRM's own page would make it. */
    makeCode: newKey,
    keysOf,
    chatsOf: (person: string): Chat[] => chats.filter((chat) => chat.person === person),
    /** Every session, CSRF value and key secret made so far. */
    secrets: (): string[] => [
      ...people.map((person) => person.token),
      ...keys.map((key) => key.secret),
      ...csrfTokens
    ],
    hold(route: string, until: Promise<void>): void {
      held.set(route, until)
    },
    set loginStatus(status: number) {
      overrides.login = status
    },
    set listStatus(status: number) {
      overrides.list = status
    },
    set computersStatus(status: number) {
      overrides.computers = status
    },
    set computerStatus(status: number) {
      overrides.computer = status
    }
  }
}
