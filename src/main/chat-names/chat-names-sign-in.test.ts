import { writeFixture } from './chat-names-write.test-fixture'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { ChatNameEntry } from '../../shared/chat-names/chat-names-contract'
import { ASK_EVERY_MS, ChatNamesService, type ChatNamesSource } from './chat-names-service'
import { startStandInCrm, type StandInCrm } from './chat-names-stand-in-crm.test-fixture'
import { readOrCreateComputerId } from './computer-identity'

const PASSWORD = 'made-up-Passw0rd!'

let crm: StandInCrm
beforeAll(async () => {
  crm = await startStandInCrm()
})
afterAll(() => {
  crm.close()
})

let dirs: string[] = []
let dir = ''
let chats: ChatNameEntry[] = []
let time = 1_000_000
let made: ChatNamesService[] = []
const folder = (): string => {
  const path = mkdtempSync(join(tmpdir(), 'chat-names-sign-in-'))
  dirs.push(path)
  return path
}
/** One run of this computer's Orca: a second one on the same folder is the same computer restarted. */
const service = (userDataPath = dir, source: ChatNamesSource = async () => chats) => {
  const created = new ChatNamesService(
    userDataPath,
    source,
    writeFixture,
    () => crm.url,
    () => time
  )
  made.push(created)
  return created
}
const entry = (chatId: string, chatName: string): ChatNameEntry => ({
  chatId,
  chatName,
  workspaceName: 'main',
  projectName: 'Ground',
  lastActiveAt: '2026-12-25T10:00:00.000Z'
})

beforeEach(() => {
  dir = folder()
  chats = [entry('s-1', 'First chat')]
  time = 1_000_000
  crm.reset()
  crm.addPerson('asha', PASSWORD, 'Asha Example')
  crm.addPerson('ben', PASSWORD, 'Ben Example')
})
afterEach(() => {
  for (const running of made) {
    running.stop()
  }
  made = []
  for (const path of dirs) {
    rmSync(path, { recursive: true, force: true })
  }
  dirs = []
})

const written = (): string =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => readFileSync(join(file.parentPath, file.name), 'utf8'))
    .join('\n')

const asked = (): string[] => crm.requests.map((request) => `${request.method} ${request.path}`)
const namesOf = (person: string): string[] => crm.chatsOf(person).map((chat) => chat.chatName)
const MAKE_KEY = 'POST /v1/org/orca/chat-names/computers'
const savedCode = (): string =>
  JSON.parse(readFileSync(join(dir, 'orca-chat-names.json'), 'utf8')).code

describe('before sign-in or a code', () => {
  it('contacts and sends nothing', async () => {
    const names = service()
    await names.check()

    expect(await names.status()).toMatchObject({ connected: false, signIn: { name: null } })
    expect(crm.requests).toEqual([])
  })

  it.each([
    ['asha', 'not-the-password'],
    ['nobody', PASSWORD]
  ])('sends nothing after a failed sign-in as %s', async (person, password) => {
    const names = service()
    const answer = await names.signIn(person, password)
    await names.check()

    expect(answer.failure).toBe('wrong')
    expect(asked()).toEqual(['POST /v1/auth/login'])
  })

  it.each([
    [403, 'not-allowed'],
    [429, 'too-many'],
    [500, 'offline']
  ])('stays unconnected when the login answers %i', async (status, failure) => {
    crm.loginStatus = status
    const answer = await service().signIn('asha', PASSWORD)

    expect(answer.failure).toBe(failure)
    expect(answer.status.connected).toBe(false)
    expect(crm.requests).toHaveLength(1)
  })

  it.each([
    [403, 'not-allowed'],
    [503, 'not-set-up'],
    [500, 'offline']
  ])('makes no key when the list answers %i', async (status, failure) => {
    crm.listStatus = status
    const answer = await service().signIn('asha', PASSWORD)

    expect(answer.failure).toBe(failure)
    expect(asked()).not.toContain(MAKE_KEY)
  })

  it('makes no key while its own chats are not read yet', async () => {
    const names = service(dir, async () => {
      throw new Error('this host cannot read its chats yet')
    })
    const answer = await names.signIn('asha', PASSWORD)

    expect(answer.failure).toBe('not-ready')
    expect(asked()).not.toContain(MAKE_KEY)
  })

  it('says why when the account has no room for another computer', async () => {
    crm.computersStatus = 409
    const answer = await service().signIn('asha', PASSWORD)

    expect(answer.failure).toBe('too-many-computers')
    expect(answer.status.connected).toBe(false)
  })
})

describe('signing in', () => {
  it('connects this computer and sends its chat and Floor names to that account only', async () => {
    const answer = await service().signIn('asha', PASSWORD)

    expect(answer.failure).toBeNull()
    expect(answer.status).toMatchObject({ connected: true, signIn: { name: 'Asha Example' } })
    const put = crm.requests.find((request) => request.method === 'PUT')
    expect(JSON.parse(put!.body)).toEqual({
      deviceId: await readOrCreateComputerId(dir),
      computerName: expect.any(String),
      chats: [entry('s-1', 'First chat')]
    })
    expect(asked()).toEqual([
      'POST /v1/auth/login',
      'GET /v1/org/orca/chat-names',
      'GET /v1/auth/csrf-token',
      MAKE_KEY,
      'PUT /v1/orca-computer/chat-names'
    ])
    expect(namesOf('asha')).toEqual(['First chat'])
    expect(namesOf('ben')).toEqual([])
  })

  it('writes no password or session, and gives the page no key', async () => {
    const names = service()
    const answer = await names.signIn('asha', PASSWORD)
    const seen = JSON.stringify([answer, await names.status()])
    const key = savedCode().split('.')[1]!
    const sessions = crm.secrets().filter((secret) => secret !== key)

    expect(sessions.length).toBeGreaterThan(0)
    for (const secret of [PASSWORD, ...sessions]) {
      expect(written()).not.toContain(secret)
      expect(seen).not.toContain(secret)
    }
    expect(seen).not.toContain(key)
  })

  it('keeps sending after a restart, without signing in again', async () => {
    await service().signIn('asha', PASSWORD)
    crm.requests.length = 0
    chats = [entry('s-1', 'After the restart')]

    const restarted = service()
    await restarted.check()

    expect(asked()).toEqual(['PUT /v1/orca-computer/chat-names'])
    expect(namesOf('asha')).toEqual(['After the restart'])
    expect((await restarted.status()).signIn).toEqual({ name: 'Asha Example' })
  })

  it('shows the other computer’s chats with their Floors, kept up to date', async () => {
    const elsewhere = [entry('s-9', 'On the other computer')]
    const there = service(folder(), async () => elsewhere)
    await there.signIn('asha', PASSWORD)
    const names = service()
    await names.signIn('asha', PASSWORD)

    const theirs = async () => {
      const status = await names.status()
      return status.chats.filter((chat) => chat.deviceId !== status.thisDeviceId)
    }
    expect(await theirs()).toMatchObject([
      { chatName: 'On the other computer', projectName: 'Ground' }
    ])

    elsewhere[0] = entry('s-9', 'Renamed there')
    await there.check()
    time += ASK_EVERY_MS
    await names.check()
    expect(await theirs()).toMatchObject([{ chatName: 'Renamed there' }])
    expect((await names.status()).computers).toHaveLength(2)
  })

  it('lists this computer once however often its person signs in', async () => {
    const names = service()
    await names.signIn('asha', PASSWORD)
    const first = savedCode()
    await names.signIn('asha', PASSWORD)

    expect(savedCode()).toBe(first)
    expect(crm.keysOf('asha')).toHaveLength(1)
    expect((await names.status()).computers).toHaveLength(1)
    expect(namesOf('asha')).toEqual(['First chat'])
  })

  it('moves this computer to the second person and leaves them nothing of the first', async () => {
    const other = service(folder(), async () => [entry('s-9', 'Asha’s other computer')])
    await other.signIn('asha', PASSWORD)
    const names = service()
    await names.signIn('asha', PASSWORD)
    chats = [entry('s-2', 'Ben’s now')]
    const answer = await names.signIn('ben', PASSWORD)

    expect(answer.failure).toBeNull()
    expect(answer.status.signIn).toEqual({ name: 'Ben Example' })
    expect(answer.status.chats.map((chat) => chat.chatName)).toEqual(['Ben’s now'])
    expect(namesOf('ben')).toEqual(['Ben’s now'])
    expect(namesOf('asha')).toEqual(['Asha’s other computer'])
  })

  it('keeps the first person’s connection when the second cannot be connected', async () => {
    const names = service()
    await names.signIn('asha', PASSWORD)
    const first = savedCode()
    crm.computersStatus = 409
    const answer = await names.signIn('ben', PASSWORD)

    expect(answer.failure).toBe('too-many-computers')
    expect(savedCode()).toBe(first)
    expect(answer.status.signIn).toEqual({ name: 'Asha Example' })
  })

  it('sign-out removes this computer’s names, and then asks nothing', async () => {
    const names = service()
    await names.signIn('asha', PASSWORD)
    const status = await names.disconnect()

    expect(status).toMatchObject({ connected: false, chats: [], signIn: { name: null } })
    expect(namesOf('asha')).toEqual([])
    expect(crm.keysOf('asha')).toEqual([])
    const count = crm.requests.length
    await names.check()
    expect(crm.requests).toHaveLength(count)
  })
})

describe('a computer already connected with a code, as this PC’s Build is', () => {
  /** The file exactly as the version before sign-in wrote it. */
  const connectedBefore = (code: string): void => {
    writeFileSync(
      join(dir, 'orca-chat-names.json'),
      JSON.stringify({ code, lastSentAt: null, problem: null, computers: [], chats: [] }, null, 2)
    )
  }

  it('keeps sending after the update and restart, with no sign-in and nothing new made', async () => {
    connectedBefore(crm.makeCode('asha'))
    const names = service()
    await names.check()
    chats = [entry('s-1', 'Renamed')]
    await names.check()

    expect([...new Set(asked())]).toEqual(['PUT /v1/orca-computer/chat-names'])
    expect(namesOf('asha')).toEqual(['Renamed'])
    expect(await names.status()).toMatchObject({ connected: true, signIn: { name: null } })
  })

  it('keeps its code when its own person signs in: nothing is made or sent twice', async () => {
    const code = crm.makeCode('asha')
    connectedBefore(code)
    const names = service()
    await names.check()
    const answer = await names.signIn('asha', PASSWORD)

    expect(answer.failure).toBeNull()
    expect(answer.status.signIn).toEqual({ name: 'Asha Example' })
    expect(savedCode()).toBe(code)
    expect(asked()).not.toContain(MAKE_KEY)
    expect(crm.keysOf('asha')).toHaveLength(1)
    expect(answer.status.computers).toHaveLength(1)
  })

  it('keeps sending when a sign-in fails part way', async () => {
    const code = crm.makeCode('asha')
    connectedBefore(code)
    const names = service()
    await names.check()
    crm.listStatus = 500
    expect((await names.signIn('asha', PASSWORD)).failure).toBe('offline')
    crm.listStatus = 200
    chats = [entry('s-1', 'Still sending')]
    await names.check()

    expect(savedCode()).toBe(code)
    expect(namesOf('asha')).toEqual(['Still sending'])
  })

  it('gets a new key at sign-in once the CRM has stopped taking its code', async () => {
    connectedBefore(`${'0'.repeat(8)}-gone.gone-secret`)
    const names = service()
    await names.check()
    expect((await names.status()).problem).toBe('disconnected')

    expect((await names.signIn('asha', PASSWORD)).failure).toBeNull()
    expect(namesOf('asha')).toEqual(['First chat'])
  })
})
