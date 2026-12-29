import { createTabsContext, type CodebaseTabsOptions } from './codebase-tabs-context'
import { createTabsEnv } from './codebase-env'
import { createTabsEdit } from './codebase-tabs-edit'
import { createTabsRead } from './codebase-tabs-read'

export type { CodebaseTabsOptions } from './codebase-tabs-context'

// The Codebases modal's tabs (sections, links, environment sets and variables), kept in the owner's existing records database
// (schema sad). Only the owner (the person the server says is asking) reads or changes them: the database's row rules decide.
// Nothing is deleted: a link, a set and a variable are DISABLED (deleted_at is the one marker) and every read leaves them out unless
// asked. A variable's VALUE is stored only sealed (the records' key file); a value is given back with the list only when the allowlist
// says it is safe to show (fail closed); every other value comes back only by an explicit reveal. Nothing is logged but a reason and a
// code, and no error text names a value.
export function createCodebaseTabs(o: CodebaseTabsOptions) {
  const ctx = createTabsContext(o)
  return { ...createTabsRead(ctx), ...createTabsEdit(ctx), ...createTabsEnv(ctx) }
}

export type CodebaseTabs = ReturnType<typeof createCodebaseTabs>
