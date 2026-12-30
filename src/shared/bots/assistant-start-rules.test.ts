import { describe, expect, it } from 'vitest'
import {
  ASSISTANT_WORKER_NOTE,
  type StartAsk,
  assistantLineHeader,
  decideAssistantStart
} from './assistant-start-rules'

const ask = (more: Partial<StartAsk> = {}): StartAsk => ({
  caller: 'assistant',
  inTerminal: false,
  active: 0,
  maxWorkers: 10,
  ...more
})

describe('decideAssistantStart', () => {
  it('leaves other callers alone', () => {
    expect(decideAssistantStart(ask({ caller: 'other', on: 'x', agent: 'codex' }))).toEqual({
      act: 'pass'
    })
  })
  it('the owner’s own turn in a Home chat is free of the hold, whatever it asks', () => {
    expect(
      decideAssistantStart(ask({ caller: 'instance-own-turn', agent: 'codex', active: 99 }))
    ).toEqual({ act: 'free' })
  })
  it('refuses on, another agent, a reused terminal and a start in a terminal, in plain words', () => {
    for (const more of [
      { on: 'laptop' },
      { agent: 'codex' },
      { terminal: 'term_1' },
      { inTerminal: true }
    ]) {
      const result = decideAssistantStart(ask(more))
      expect(result.act).toBe('refuse')
      expect(result.act === 'refuse' && result.say).toContain('Claude chats on this computer')
    }
  })
  it('starts when there is room, queues when the limit is reached', () => {
    expect(decideAssistantStart(ask({ active: 9 }))).toEqual({ act: 'tree' })
    expect(decideAssistantStart(ask({ active: 10 }))).toEqual({ act: 'queue' })
    expect(decideAssistantStart(ask({ caller: 'instance-in-assistant-turn', active: 12 }))).toEqual(
      { act: 'queue' }
    )
  })
  it('a worker’s helper never waits, but the same refusals hold', () => {
    expect(decideAssistantStart(ask({ caller: 'worker', active: 50 }))).toEqual({ act: 'tree' })
    expect(decideAssistantStart(ask({ caller: 'worker', agent: 'codex' })).act).toBe('refuse')
  })
  it('the limit can be raised', () => {
    expect(decideAssistantStart(ask({ active: 2, maxWorkers: 2 }))).toEqual({ act: 'queue' })
    expect(decideAssistantStart(ask({ active: 2, maxWorkers: 4 }))).toEqual({ act: 'tree' })
  })
})

describe('the line and the note', () => {
  it('says how many work and wait', () => {
    expect(assistantLineHeader(7, 10, 2)).toBe('7 of 10 working, 2 waiting in line')
    expect(assistantLineHeader(1, 10, 0)).toBe('1 of 10 working')
  })
  it('asks for a progress line and names the places', () => {
    expect(ASSISTANT_WORKER_NOTE).toContain('update_task_progress')
    expect(ASSISTANT_WORKER_NOTE).toContain('every 5 minutes')
    expect(ASSISTANT_WORKER_NOTE).toContain('orca-worker-<your dispatch id>')
  })
})
