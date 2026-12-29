import { callRuntimeResult } from '@/web/runtime/client/web-runtime-calls'
import { KnowledgeError, type KnowledgeCall, type KnowledgeProblem } from './knowledge-types'

const TIMEOUT_MS = 30_000
const PROBLEMS: readonly KnowledgeProblem[] = [
  'bad_request',
  'not_found',
  'forbidden',
  'loop',
  'conflict',
  'not_ready'
]

function toProblem(error: unknown): KnowledgeError {
  if (error instanceof KnowledgeError) {
    return error
  }
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : null
  const message = error instanceof Error ? error.message : ''
  return new KnowledgeError(PROBLEMS.find((one) => one === code) ?? 'unreachable', message)
}

/** The one place where the screen talks to the engine: the Orca server passes it on and adds who is asking. */
export const callKnowledge: KnowledgeCall = async (method, params) => {
  try {
    return await callRuntimeResult('knowledge.call', { method, params }, TIMEOUT_MS)
  } catch (error) {
    throw toProblem(error)
  }
}
