import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { KnowledgeEngineHost } from './knowledge-engine-host'

let profile: string
let host: KnowledgeEngineHost
const owner = { who: 'owner', how: 'screen' } as const

const freePort = (): Promise<number> =>
  new Promise((done) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as { port: number }
      server.close(() => done(port))
    })
  })

beforeEach(() => {
  profile = mkdtempSync(join(tmpdir(), 'knowledge-host-'))
  host = new KnowledgeEngineHost({ profile: () => profile, log: () => {} })
})
afterEach(async () => {
  host.stop()
  await new Promise((done) => setTimeout(done, 300))
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

describe('the engine of the knowledge tree', () => {
  it('is not started where nobody set it up', async () => {
    expect(host.isSetUp()).toBe(false)
    await expect(host.call(owner, 'health', {})).rejects.toMatchObject({ code: 'not_ready' })
  })

  it('stays quiet on a computer without knowledge.json, or with a broken one, or without the engine folder', async () => {
    const quiet = async (asker: KnowledgeEngineHost): Promise<void> => {
      expect(asker.isSetUp()).toBe(false)
      await expect(asker.call(owner, 'health', {})).rejects.toMatchObject({ code: 'not_ready' })
      await expect(asker.call(owner, 'structure.list', {})).rejects.toMatchObject({
        code: 'not_ready',
        message: expect.stringContaining('not set up')
      })
    }
    await quiet(host)
    expect(readdirSync(profile)).toEqual([])
    for (const broken of ['', '{', '{"dir":"relative"}', 'null', '[]']) {
      writeFileSync(join(profile, 'knowledge.json'), broken)
      await quiet(new KnowledgeEngineHost({ profile: () => profile, log: () => {} }))
    }
    // Set up, but the release has no src/knowledge-engine (an older release, or a pack without it): same answer, nothing started.
    const tree = join(profile, 'tree')
    writeFileSync(
      join(profile, 'knowledge.json'),
      JSON.stringify({ dir: tree, port: await freePort() })
    )
    const lines: string[] = []
    const noEngine = new KnowledgeEngineHost({
      profile: () => profile,
      engine: () => null,
      log: (line) => lines.push(line)
    })
    await expect(noEngine.call(owner, 'health', {})).rejects.toMatchObject({ code: 'not_ready' })
    expect(existsSync(tree)).toBe(false)
    expect(lines).toEqual([])
    expect(readdirSync(profile)).toEqual(['knowledge.json'])
  })

  it('starts with the first call, keeps the error codes, and passes on who asks', async () => {
    const settings = { dir: join(profile, 'tree'), port: await freePort() }
    writeFileSync(join(profile, 'knowledge.json'), JSON.stringify(settings))
    const [health] = await Promise.all([
      host.call(owner, 'health', {}),
      host.call(owner, 'structure.list', {})
    ])
    expect(health).toMatchObject({ ready: true, nodes: 0 })
    const added = (await host.call(owner, 'node.add', { name: 'Services', parent: null })) as {
      card: { id: string }
    }
    await expect(host.call(owner, 'node.get', { id: 'none' })).rejects.toMatchObject({
      code: 'not_found'
    })
    const other = { who: 'crm:asha', how: 'screen' } as const
    await expect(host.call(other, 'node.get', { id: added.card.id })).rejects.toMatchObject({
      code: 'not_found'
    })
  })
})
