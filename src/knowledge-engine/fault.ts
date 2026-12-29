import type { KnowledgeErrorCode } from '../shared/knowledge/knowledge-types.ts'

/** An answer the caller can act on; anything else that throws is a bug in the engine. */
export class KnowledgeFault extends Error {
  readonly code: KnowledgeErrorCode
  constructor(code: KnowledgeErrorCode, message: string) {
    super(message)
    this.name = 'KnowledgeFault'
    this.code = code
  }
}

export const notFound = (message = 'This is not in the tree.'): KnowledgeFault =>
  new KnowledgeFault('not_found', message)
export const badRequest = (message: string): KnowledgeFault =>
  new KnowledgeFault('bad_request', message)
export const forbidden = (message = 'You cannot do this.'): KnowledgeFault =>
  new KnowledgeFault('forbidden', message)
