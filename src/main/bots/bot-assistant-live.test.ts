import { assistantFixture } from '../../shared/bots/assistant-test-fixture'
import { describe, expect, it } from 'vitest'
import { type AssistantWorker, buildAssistantLive } from './bot-assistant-live'

const NOW = 10 * 60_000 * 3
const worker = (over: Partial<AssistantWorker> = {}): AssistantWorker => ({
  id: 'w',
  title: 'Write the page',
  agent: 'claude',
  state: 'working',
  dispatchId: 'd1',
  workspace: null,
  server: null,
  pr: null,
  startedAt: 1,
  source: { source: 'app', title: null },
  botId: 'b1',
  botName: 'Lead Bot',
  ...over
})
const build = (more: Partial<Parameters<typeof buildAssistantLive>[0]> = {}) =>
  buildAssistantLive({
    items: [],
    workers: [worker()],
    botId: 'b1',
    assistantChatId: 'a',
    queued: [],
    running: 1,
    maxWorkers: 10,
    now: NOW,
    ...more
  })

describe('the Assistant live list', () => {
  it('a worker with no sign of life for ten minutes is stuck', () => {
    expect(build().rows[0]?.state).toBe('stuck')
  })
  it('a recent heartbeat keeps it working', () => {
    const live = build({ activity: new Map([['d1', NOW - 60_000]]) })
    expect(live.rows[0]?.state).toBe('working')
  })
  it('a worker that waits for the owner’s yes is not stuck, and its hold is a row with buttons’ data', () => {
    const live = build({
      holds: [
        {
          number: 2,
          at: NOW - 1000,
          approvalId: 'ap',
          dispatchId: 'd1',
          say: 'Push main to origin',
          command: 'git push origin main'
        }
      ]
    })
    const states = live.rows.map((row) => row.state)
    expect(states).toContain('needs_you')
    expect(live.rows.find((row) => row.dispatchId === 'd1' && !row.hold)?.state).toBe('working')
    const hold = live.rows.find((row) => row.hold)
    expect(hold?.hold).toMatchObject({ number: 2, approvalId: 'ap', dispatchId: 'd1' })
    expect(hold?.title).toBe('Hold 2: Push main to origin')
    // The hold is first: what needs the owner comes before what runs.
    expect(live.rows[0]?.hold?.number).toBe(2)
  })
  it('a line entry shows as queued with how many wait', () => {
    const live = build({
      workers: [],
      queued: [{ id: 'q1', title: 'Next job', item: 4, itemUid: 'u', at: NOW }],
      running: 0
    })
    expect(live.queued).toBe(1)
    expect(live.rows[0]).toMatchObject({ state: 'queued', item: 4 })
  })
})

describe('a job whose instance Home was deleted', () => {
  const item = (over: object = {}) =>
    assistantFixture<Parameters<typeof buildAssistantLive>[0]['items'][number]>({
      uid: 'u1',
      number: 3,
      title: 'Sort the mail',
      status: 'working',
      owner: { botId: 'b1', name: 'Lead Bot' },
      chat: { id: 'a', title: null },
      links: [],
      lastActivityAt: 1,
      createdAt: 1,
      question: null,
      wait: null,
      ...over
    })
  it('keeps a new handoff working while its Home picks it up', () => {
    const live = build({
      workers: [],
      items: [item()],
      instanceOfItem: new Map([['u1', { name: 'Home', gone: false, assignedAt: NOW }]])
    })
    expect(live.rows[0]).toMatchObject({ state: 'working', who: 'Home', step: 'Assigned to Home' })
  })

  it('says so on the row, with the instance marked deleted', () => {
    const live = build({
      workers: [],
      items: [item()],
      instanceOfItem: new Map([['u1', { name: 'Home 2 (Emails)', gone: true }]])
    })
    expect(live.rows[0]).toMatchObject({
      state: 'stuck',
      instance: 'Home 2 (Emails) (deleted)',
      step: 'Its Home was deleted. Give the work to another instance, or undo it.'
    })
  })
  it('an instance that is still there reads as before', () => {
    const live = build({
      workers: [],
      items: [item()],
      instanceOfItem: new Map([['u1', { name: 'Home 2 (Emails)', gone: false }]])
    })
    expect(live.rows[0]).toMatchObject({
      instance: 'Home 2 (Emails)',
      step: 'In progress, but nothing is running for it'
    })
  })
})
