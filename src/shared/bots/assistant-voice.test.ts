import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_VOICE_ENDED_KEEP_MS,
  ASSISTANT_VOICE_JOB_NOTE,
  assistantVoiceJobs,
  newAssistantVoiceMemory
} from './assistant-voice'
import type { AssistantLive, AssistantLiveRow } from './bot-assistant-live'

const row = (over: Partial<AssistantLiveRow>): AssistantLiveRow => ({
  id: 'item:u1',
  title: 'Write the page',
  state: 'working',
  who: null,
  bot: null,
  chat: null,
  step: 'Drafting',
  stepAt: 1,
  startedAt: 1,
  item: 1,
  itemUid: 'u1',
  itemBotId: 'b',
  dispatchId: 'd1',
  pr: null,
  ask: null,
  canUndo: false,
  hold: null,
  ...over
})
const live = (...rows: AssistantLiveRow[]): AssistantLive => ({
  rows,
  running: 0,
  maxWorkers: 10,
  queued: 0,
  chats: [],
  others: 0,
  at: 0
})

describe('the Assistant’s jobs for the voice', () => {
  it('gives each state its word', () => {
    const jobs = assistantVoiceJobs(
      live(
        row({ id: 'a', state: 'working' }),
        row({ id: 'b', state: 'queued' }),
        row({ id: 'c', state: 'needs_you', step: 'Which date?' }),
        row({ id: 'd', state: 'ready', step: 'Page done' }),
        row({ id: 'e', state: 'stopped', step: 'The worker failed' }),
        row({ id: 'f', state: 'stopped', step: 'Stopped by you' })
      )
    )
    expect(jobs.map((j) => [j.id, j.state])).toEqual([
      ['a', 'working'],
      ['b', 'waiting'],
      ['c', 'needs you'],
      ['d', 'done'],
      ['e', 'failed'],
      ['f', 'stopped']
    ])
  })
  it('a hold is a job with its number and sentence', () => {
    const [job] = assistantVoiceJobs(
      live(
        row({
          id: 'hold:ap',
          state: 'needs_you',
          hold: {
            number: 3,
            say: 'Send an email to Ravi',
            command: null,
            dispatchId: 'd',
            approvalId: 'ap'
          }
        })
      )
    )
    expect(job).toMatchObject({ name: 'Hold 3: Send an email to Ravi', state: 'needs you' })
  })
  it('a finished job stays for two minutes after it left the list, then goes', () => {
    const memory = newAssistantVoiceMemory()
    assistantVoiceJobs(live(row({ id: 'a' })), memory, 1000)
    const after = assistantVoiceJobs(live(), memory, 2000)
    expect(after).toMatchObject([{ id: 'a', ended: true, outcome: 'completed', state: 'done' }])
    expect(
      assistantVoiceJobs(live(), memory, 2000 + ASSISTANT_VOICE_ENDED_KEEP_MS - 1)
    ).toHaveLength(1)
    expect(assistantVoiceJobs(live(), memory, 2000 + ASSISTANT_VOICE_ENDED_KEEP_MS + 1)).toEqual([])
  })
  it('says the note in plain words and forbids a background agent', () => {
    expect(ASSISTANT_VOICE_JOB_NOTE).toContain('Do not use a background agent')
    expect(ASSISTANT_VOICE_JOB_NOTE).toContain('one short line')
  })
})
