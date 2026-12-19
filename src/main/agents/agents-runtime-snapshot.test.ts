import { afterEach, expect, it } from 'vitest'
import { CONTENT, makeHarness, type Harness } from './agents-test-harness'
import { runtimeReader } from './agents-runtime-snapshot'

const opened: Harness[] = []
afterEach(() => {
  for (const h of opened.splice(0).toReversed()) {
    h.dispose()
  }
})

async function setup() {
  const h = makeHarness()
  opened.push(h)
  const s = h.service
  h.user('ava', 'Ava')
  const actor = s.actorOfDevice('dev-ava')!
  const other = h.user('ben', 'Ben')
  const template = await s.createTemplate(actor, {
    name: 'Review',
    content: CONTENT,
    requestKey: 'tpl'
  })
  const { id: instanceId } = await s.createInstance(actor, {
    templateId: template.id,
    requestKey: 'bot'
  })
  const floor = { instanceId, floorId: 'billing' }
  h.floors.set(floor.floorId, { id: floor.floorId, name: 'Billing' })
  await s.assignFloor(actor, { ...floor, requestKey: 'assign' })
  const main = s.listChats(actor, floor).items[0]!.chatId
  const { chatId } = await s.createChat(actor, { ...floor, role: 'lead', requestKey: 'second' })
  await s.sendChat(actor, { chatId, text: 'Private words', requestKey: 'first' })
  const read = () => runtimeReader(structuredClone(s.runtimeSnapshot()), h.ports)
  return { h, s, actor, other, instanceId, floor, main, chatId, read }
}

it('rechecks live Floor and bot visibility against the committed owner, grants and device binding', async () => {
  const { h, s, actor, other, instanceId, floor, chatId, read } = await setup()
  const live = read()
  expect(live.deviceRole('dev-ava')).toBe('member')
  expect(live.actorOfDevice('dev-ava')).toEqual(actor)
  expect(live.acceptsSend(actor, chatId)).toBe(true)
  expect(live.acceptsSend(other, chatId)).toBe(false)
  expect(live.acceptsSend({ ...other, role: 'owner' }, chatId)).toBe(false)
  expect(live.resolveChatScope(chatId, instanceId, 'folder:other')).toBeNull()
  expect(live.memoryScope(chatId, instanceId, actor)).toEqual({
    ...floor,
    role: 'lead',
    orgId: 'org-test',
    ownerUserId: 'ava'
  })
  h.hiddenFloors.set(actor.userId, new Set([floor.floorId]))
  expect(live.acceptsSend(actor, chatId)).toBe(false)
  expect(live.botTreeChats(instanceId).get(chatId)).toBeNull()
  h.hiddenFloors.clear()
  s.unbindDevice(h.owner, 'dev-ava')
  const revoked = read()
  expect(revoked.deviceRole('dev-ava')).toBe('revoked')
  expect(revoked.memoryScope(chatId, instanceId, actor)).toBeNull()
  expect(revoked.acceptsSend(actor, chatId)).toBe(false)
  s.setFloorGrants(h.owner, { userId: 'ava', floorIds: [] })
  expect(read().resolveChatScope(chatId, instanceId)).toBeNull()
  h.bots.delete(instanceId)
  expect(live.resolveChatScope(chatId, instanceId)).toBeNull()
})

it('keeps worker attribution and protected journal cutoffs in a cloned snapshot across restart', async () => {
  const { h, s, actor, instanceId, floor, main, chatId, read } = await setup()
  const worker = await s.createChat(actor, {
    ...floor,
    role: 'worker',
    leadChatId: chatId,
    requestKey: 'job'
  })
  const input = { ...floor, sourceChatIds: [chatId], destinationChatId: main, quit: true }
  const { revision } = await s.mergePreview(actor, input)
  await s.mergeChats(actor, { ...input, revision, requestKey: 'merge' })
  expect(read().botTreeChats(instanceId)).toEqual(s.botTreeChats(instanceId))
  const next = h.reopen()
  opened.push(next)
  next.ports.chats.rootOf = (id) => (id === 'alias' ? chatId : id)
  const current = runtimeReader(structuredClone(next.service.runtimeSnapshot()), next.ports)
  expect(current.isRetiredChat('alias')).toBe(true)
  expect(current.redirectedChatId('alias')).toBe(main)
  expect(current.protectsChatHistory(main)).toBe(true)
  expect(current.protectedThrough(chatId)).toBe(1)
  expect(current.acceptsSend(actor, 'alias')).toBe(false)
  expect(current.acceptsSend(actor, main)).toBe(true)
  expect(current.mergedSources(main, instanceId, actor)).toEqual(
    next.service.mergedSources(main, instanceId, actor)
  )
  expect(current.resolveChatScope(worker.chatId, instanceId)).toEqual({
    ...floor,
    role: 'worker',
    leadChatId: main
  })
  expect(current.satellitePairs()).toEqual(next.service.satellitePairs())
})
