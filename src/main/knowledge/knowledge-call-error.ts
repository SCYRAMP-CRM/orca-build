import type { KnowledgeErrorCode } from '../../shared/knowledge/knowledge-types'

/** An answer of the engine that is not data; its code reaches the caller as `error.code`. */
export class KnowledgeCallError extends Error {
  constructor(
    readonly code: KnowledgeErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'KnowledgeCallError'
  }
}
