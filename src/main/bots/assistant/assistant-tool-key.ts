// A key for the Assistant's own tool server. A chat's session id is a name any shell can write into
// its environment; this key is made when the Assistant's tool server is set up, given to that server
// alone, and only its fingerprint is kept (on disk, so a tool server that outlives a restart still
// works). It stops another chat posing as the Assistant by its id. It does not stop a program that
// reads another process's memory or rewrites Orca's data files as the same Windows user.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'

const FILE = 'assistant-tool-keys.json'
/** A relaunch may start a new tool server while an older agent still runs. */
const KEEP_PER_CHAT = 4
const KEEP_CHATS = 20

type Held = Record<string, string[]>

const file = (): string => join(getAppEnvironment().getPath('userData'), FILE)
const fingerprint = (key: string): string => createHash('sha256').update(key).digest('hex')

async function read(): Promise<Held> {
  try {
    const value: unknown = JSON.parse(await fsp.readFile(file(), 'utf8'))
    if (typeof value !== 'object' || value === null) {
      return {}
    }
    return Object.fromEntries(
      Object.entries(value).map(([chat, list]) => [
        chat,
        Array.isArray(list) ? list.filter((entry) => typeof entry === 'string') : []
      ])
    )
  } catch {
    return {}
  }
}

let writing: Promise<unknown> = Promise.resolve()

/** A new key for this chat's tool server. */
export function mintAssistantToolKey(sessionId: string): Promise<string> {
  const key = randomBytes(32).toString('hex')
  const next = writing.then(async () => {
    const held = await read()
    const kept = [...(held[sessionId] ?? []), fingerprint(key)].slice(-KEEP_PER_CHAT)
    delete held[sessionId]
    held[sessionId] = kept
    for (const old of Object.keys(held).slice(0, -KEEP_CHATS)) {
      delete held[old]
    }
    const target = file()
    const temporary = `${target}.${process.pid}.tmp`
    await fsp.mkdir(join(target, '..'), { recursive: true })
    await fsp.writeFile(temporary, `${JSON.stringify(held)}\n`, { encoding: 'utf8', mode: 0o600 })
    await fsp.rename(temporary, target)
    return key
  })
  writing = next.catch(() => {})
  return next
}

export async function assistantToolKeyHolds(
  sessionId: string,
  key: string | undefined
): Promise<boolean> {
  if (!key) {
    return false
  }
  await writing
  const presented = Buffer.from(fingerprint(key))
  return ((await read())[sessionId] ?? []).some((entry) => {
    const known = Buffer.from(entry)
    return known.length === presented.length && timingSafeEqual(known, presented)
  })
}
