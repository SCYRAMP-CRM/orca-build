/** The record-only memory guard a Windows server runs beside itself. */
export const AGENT_MEMORY_HELPER_FILENAME = 'orca-agent-memory.exe'
/** Written by the build; the server starts the helper only when the file still matches. */
export const AGENT_MEMORY_HELPER_HASH_FILENAME = `${AGENT_MEMORY_HELPER_FILENAME}.sha256`
