import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'

const talks = vi.hoisted(() => ({
  start: vi.fn(),
  status: vi.fn(),
  ask: vi.fn(),
  read: vi.fn(),
  cancel: vi.fn(),
  end: vi.fn()
}))
vi.mock('../../../../claude-subscriptions/claude-subscriptions', () => ({
  voiceClaudeTalks: talks,
  knowledgeClaudeDoor: talks
}))

import { VoiceReplyRefused } from '../../../../claude-subscriptions/voice-claude-reply'
import { KNOWLEDGE_CLAUDE_METHODS } from './knowledge-claude-methods'
import { VOICE_CLAUDE_METHODS } from './voice-claude-methods'

const method = (name: string) => {
  const found = VOICE_CLAUDE_METHODS.find((entry) => entry.name === name)
  if (!found) {
    throw new Error(`no method ${name}`)
  }
  return found
}
const as = (caller: RpcContext['caller']): RpcContext => ({ caller }) as RpcContext
const local = as({ kind: 'local-cli' } as never)

describe('the voice talk’s calls', () => {
  it('are never shared, and none can be made from a phone or another computer', async () => {
    const phone = as({ kind: 'paired-device', deviceId: 'd' } as never)
    for (const entry of [...VOICE_CLAUDE_METHODS, ...KNOWLEDGE_CLAUDE_METHODS]) {
      expect(entry.share).toBe('not-shared')
      await expect(
        (async () =>
          entry.handler(
            { talkId: 't', system: '', prompt: 'p', replyId: 'r', after: 0 } as never,
            phone
          ))()
      ).rejects.toThrow(/this computer only/)
    }
    expect(talks.start).not.toHaveBeenCalled()
  })

  it('pass a start and a read on to the talk, and a refusal comes back as words', async () => {
    talks.start.mockResolvedValue({ ok: false, code: 'not-allowed', message: 'No access.' })
    expect(await method('voiceClaude.start').handler({} as never, local)).toEqual({
      ok: false,
      code: 'not-allowed',
      message: 'No access.'
    })
    talks.ask.mockRejectedValue(new VoiceReplyRefused('The talk has ended.'))
    expect(
      await method('voiceClaude.ask').handler(
        { talkId: 't', system: '', prompt: 'p' } as never,
        local
      )
    ).toEqual({ refused: 'The talk has ended.' })
    talks.read.mockResolvedValue({ text: 'a', next: 1, done: false })
    expect(
      await method('voiceClaude.read').handler(
        { talkId: 't', replyId: 'r', after: 0 } as never,
        local
      )
    ).toEqual({ text: 'a', next: 1, done: false })
  })
})
