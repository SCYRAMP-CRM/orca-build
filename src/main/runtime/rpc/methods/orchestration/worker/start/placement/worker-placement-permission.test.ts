import { describe, expect, it, vi } from 'vitest'
import { assistantFixture } from '../../../../../../../../shared/bots/assistant-test-fixture'

const created = vi.hoisted(() =>
  vi.fn(async (_args: { options?: Record<string, string> }) => ({
    identity: { handle: 'h', sessionId: 's' }
  }))
)
vi.mock('../../../structured-workers/orchestration-structured-worker-session', () => ({
  createStructuredWorkerSession: created
}))

import { createStructuredWorkerSessionForWorktree } from './worker-placement-topology'

const start = async (agent: 'claude' | 'codex', parent: 'claude' | 'codex') => {
  created.mockClear()
  await createStructuredWorkerSessionForWorktree(
    assistantFixture({
      agent,
      worktreeId: 'w',
      dispatchId: 'd',
      parentPermission: { agent: parent, mode: 'full-access' },
      effects: []
    })
  )
  return created.mock.calls[0]![0].options
}

describe('a job of the other agent', () => {
  it('starts in Full access too, whichever agent its parent is', async () => {
    expect(await start('codex', 'claude')).toEqual({ permissionMode: 'full-access' })
    expect(await start('claude', 'codex')).toEqual({ permissionMode: 'full-access' })
  })
})
