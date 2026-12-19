// The submitted question stays in the instance's object store. Replies stay in the original journal.
export const AGENTS_QUICK_SQL = `
  CREATE TABLE IF NOT EXISTS agents_quick (
    assignment_id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    request_key TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    instance_id TEXT NOT NULL,
    floor_id TEXT,
    floor_name TEXT,
    chat_id TEXT NOT NULL,
    chat_name TEXT NOT NULL,
    session_id TEXT NOT NULL,
    after_sequence INTEGER NOT NULL CHECK(after_sequence >= 0),
    message_id TEXT NOT NULL UNIQUE,
    question_key TEXT NOT NULL,
    delivery TEXT NOT NULL CHECK(delivery IN ('sending', 'sent', 'failed')),
    created_at INTEGER NOT NULL,
    UNIQUE(actor_id, request_key),
    CHECK((floor_id IS NULL) = (floor_name IS NULL))
  );
  CREATE INDEX IF NOT EXISTS idx_agents_quick_history
    ON agents_quick(actor_id, instance_id, created_at DESC);
`
