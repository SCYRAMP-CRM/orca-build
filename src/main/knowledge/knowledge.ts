import { KnowledgeEngineHost } from './knowledge-engine-host'

/** The one engine of this server. It ends when this process ends, because it watches the pipe to it. */
export const knowledgeEngine = new KnowledgeEngineHost({
  profile: () => process.env.ORCA_USER_DATA
})
