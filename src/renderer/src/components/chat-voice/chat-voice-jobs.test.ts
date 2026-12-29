import { describe, expect, it } from 'vitest'
import {
  EMPTY_STRUCTURED_AGENT_SESSION,
  type StructuredAgentSessionState
} from '../../../../shared/agent-session/view/live-read/structured-agent-session-reducer'
import type { AgentChildWorkView } from '../../../../shared/agent-status/child-work/agent-status-child-work-view'
import { chatVoiceJobs } from './chat-voice-jobs'

const child = (providerId: string, patch: Partial<AgentChildWorkView> = {}): AgentChildWorkView =>
  ({
    id: `w-${providerId}`,
    providerId,
    kind: 'agent',
    state: 'working',
    membership: 'live',
    firstObservedAt: 1,
    observedAt: 2,
    stoppable: true,
    ...patch
  }) as unknown as AgentChildWorkView

const state = (
  backgroundTasks: Partial<NonNullable<StructuredAgentSessionState['backgroundTasks']>> | null
): StructuredAgentSessionState => ({
  ...EMPTY_STRUCTURED_AGENT_SESSION,
  backgroundTasks: backgroundTasks && { state: 'monitoring', ...backgroundTasks }
})

describe('the jobs a chat runs, as the voice names them', () => {
  it('names a running job, what it does now, and how an ended one ended', () => {
    const jobs = chatVoiceJobs(
      state({
        tasks: [{ id: 'a1', kind: 'agent', description: 'job 1: Bhatia plan' }],
        settledTasks: [{ id: 'a2', kind: 'agent', description: 'job 2: Rao quote' }],
        children: [
          child('a1', { operation: { toolName: 'Read', input: 'plan.pdf' } } as never),
          child('a2', {
            membership: 'settled',
            outcome: 'succeeded',
            lastMessage: 'The quote is ready.'
          } as never)
        ]
      })
    )
    expect(jobs.find((job) => job.id === 'a1')).toEqual({
      id: 'a1',
      name: 'job 1: Bhatia plan',
      activity: 'Read: plan.pdf',
      ended: false,
      outcome: '',
      result: ''
    })
    expect(jobs.find((job) => job.id === 'a2')).toMatchObject({
      ended: true,
      outcome: 'completed',
      result: 'The quote is ready.'
    })
  })

  it('works with a server that lists tasks but no details, and with none at all', () => {
    expect(
      chatVoiceJobs(state({ tasks: [{ id: 'c1', kind: 'command', name: 'build' }] }))
    ).toMatchObject([{ id: 'c1', name: 'build', ended: false, activity: '' }])
    expect(chatVoiceJobs(state(null))).toEqual([])
  })

  it('leaves out a helper of a helper, and never says how a job ended when that is not known', () => {
    const jobs = chatVoiceJobs(
      state({
        children: [
          child('a1', { membership: 'settled', outcome: 'unknown' } as never),
          child('b1', { parentChildWorkId: 'w-a1' } as never)
        ]
      })
    )
    expect(jobs).toMatchObject([{ id: 'a1', ended: true, outcome: '' }])
  })

  it('passes no secret on', () => {
    const secret = `sk-ant-api03-${'a'.repeat(60)}`
    const [job] = chatVoiceJobs(
      state({ tasks: [{ id: 'c1', kind: 'command', description: `run with ${secret}` }] })
    )
    expect(job.name).not.toContain(secret)
  })
})
