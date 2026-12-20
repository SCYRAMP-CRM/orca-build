import { join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import { makeHarness, CONTENT } from './agents-test-harness'

const cleanups: (() => void)[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const close of cleanups.splice(0).toReversed()) {
    close()
  }
})
function fixture() {
  const h = makeHarness()
  cleanups.push(h.dispose)
  const { service, owner } = h
  const db = new SyncDatabase(join(h.dir, 'bot-items.sqlite'))
  cleanups.push(() => db.close())
  h.ports.builtinTemplates = () =>
    Array.from({ length: 24 }, (_, i) => ({
      id: `preset-${i}`,
      name: `Example ${i}`,
      content: CONTENT
    }))
  const bots = ['Calendar', 'Writing', 'Planning', 'Assistant', 'Studio', 'Destination'].map(
    (name, i) => ({
      id: `local-${i}`,
      name,
      agent: i === 1 ? 'claude' : 'codex',
      createdAt: 400 + i,
      chatSessionId: i === 4 ? null : `home-${i}`
    })
  )
  for (const b of bots.slice(0, 5)) {
    h.bots.set(b.id, b)
  }
  service.mapLegacy(owner)
  service.ownerTemplates.run(
    owner,
    bots.slice(0, 3).map((b) => ({ instanceId: b.id, expectedName: b.name })),
    'setup'
  )
  h.bots.set(bots[5].id, bots[5])
  return { h, bots, owner, service, db }
}

it('reads the authorized mixed roster without mapping, counts or links for pending bots, including after retirement and rename', () => {
  const { h, bots, owner, service, db } = fixture()
  const member = h.user('reader', 'Reader')
  const changes = () => db.prepare('PRAGMA data_version').get()
  const before = changes()
  const input = { readOnly: true, withoutVisibleTemplate: true }
  const three = service.listTemplates(owner, { readOnly: true })
  expect(three.total).toBe(3)
  expect(three.items.map((t) => t.instanceCount)).toEqual([1, 1, 1])
  const registered = service.listInstances(owner, input)
  expect(registered.items.map((i) => i.id)).toEqual(['local-3', 'local-4'])
  expect(registered.total).toBe(2)
  expect(registered.pendingBots).toEqual([
    { id: 'local-5', name: 'Destination', engine: 'codex', hasHome: true }
  ])
  expect(service.listInstances(member, input)).toEqual({ items: [], total: 0 })
  expect(() => service.getInstance(owner, 'local-5', true)).toThrow()
  expect(service.listInstances(owner, { ...input, query: 'absent' })).toEqual({
    items: [],
    total: 0
  })
  h.bots.delete('local-4')
  h.bots.set(bots[5].id, { ...bots[5], name: 'Renamed' })
  const after = service.listInstances(owner, input)
  expect(after.items.map((i) => i.id)).toEqual(['local-3'])
  expect(after.pendingBots).toEqual([
    { id: 'local-5', name: 'Renamed', engine: 'codex', hasHome: true }
  ])
  expect(() => service.getInstance(owner, 'local-4', true)).toThrow()
  expect(service.listTemplates(owner, { readOnly: true })).toEqual(three)
  expect(changes()).toEqual(before)
  expect(h.bots.get('local-5')?.chatSessionId).toBe('home-5')
  expect(service.mapLegacy(owner).instancesMapped).toBe(1)
  const ready = service.listInstances(owner, input)
  expect(ready.pendingBots).toBeUndefined()
  expect(ready.items.map((i) => i.id)).toEqual(['local-3', 'local-5'])
  expect(ready.items[1].homeChatId).toBe('home-5')
})

it.each(['A', 'B', 'AB'])(
  'rejects unmapped work %s before object or reference checks and preserves originals through normal legacy indexing',
  (which) => {
    const { h, bots, owner, service, db } = fixture()
    const bot = bots[3]
    const manifest = {
      ownerUserId: owner.userId,
      organizationId: owner.orgId,
      targets: [{ instanceId: bot.id, expectedName: bot.name }]
    }
    const dry = () =>
      service.ownerTemplates.maintain({ manifest, action: 'setup', review: { dryRun: true } })
    const attachment = join(h.dir, 'synthetic.png')
    writeFileSync(attachment, 'test')
    const ids = [...which]
    for (const uid of ids) {
      const chatId = `thread-${uid}`
      h.items.add(
        {
          uid,
          ownerBotId: bot.id,
          chatId,
          source: { kind: 'chat', title: null },
          title: `Work ${uid}`,
          status: uid === 'A' ? 'working' : 'planned',
          links: []
        },
        { kind: 'bot', botId: bot.id, chatId }
      )
      h.items.ownerComment(uid, `Reply ${uid}`, { kind: 'owner' }, [
        { path: attachment, name: 'synthetic.png', bytes: 4 }
      ])
      h.sent.push({ chatId, text: `Earlier ${uid}` })
    }
    const snap = () => ({
      work: ids.map((id) => [h.items.get(id), h.items.events(id, 0, 100)]),
      access: db.prepare('SELECT * FROM agents_template_access').all(),
      device: db.prepare('SELECT * FROM agents_device_binding').all(),
      owner: db.prepare('SELECT * FROM agents_user').all(),
      chats: structuredClone(h.sent),
      bots: structuredClone(h.bots),
      file: readFileSync(attachment)
    })
    const original = snap()
    const dataVersion = db.prepare('PRAGMA data_version').get()
    const queries = vi.spyOn(SyncDatabase.prototype, 'prepare')
    const objects = vi.spyOn(h.store, 'has')
    expect(dry).toThrow(expect.objectContaining({ code: 'template_changed' }))
    expect(queries.mock.calls.at(-1)?.[0]).toContain('NOT EXISTS (SELECT 1 FROM agents_issue')
    expect(objects).not.toHaveBeenCalled()
    queries.mockRestore()
    expect(db.prepare('PRAGMA data_version').get()).toEqual(dataVersion)
    expect(snap()).toEqual(original)
    // The stock operation is broader than an item-only repair: it also registers the pending bot.
    expect(service.mapLegacy(owner)).toMatchObject({ instancesMapped: 1, issuesMapped: ids.length })
    expect(service.mapLegacy(owner)).toMatchObject({ instancesMapped: 0, issuesMapped: 0 })
    const review = dry()
    expect(review.rows[0].change).toBe('created')
    expect(
      service.ownerTemplates.maintain({
        manifest,
        action: 'setup',
        review: { dryRun: false, confirm: review.reviewId }
      }).rows[0].change
    ).toBe('created')
    expect(dry().rows[0].change).toBe('linked')
    for (const uid of ids) {
      expect(service.getIssue(owner, uid).origin).toMatchObject({
        instanceId: bot.id,
        chatId: `thread-${uid}`,
        templateId: null
      })
    }
    expect(snap()).toEqual(original)
  }
)
