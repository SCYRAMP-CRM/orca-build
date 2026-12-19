import { createHash, randomUUID } from 'node:crypto'
import { mintAgentSessionOperationId } from '../runtime/orchestration/mailbox/structured-pointer/structured-pointer-operation-id'
import type {
  AgentChatInstance,
  AgentPage,
  AgentQuickEntry,
  AgentQuickInput,
  AgentQuickTarget,
  AgentsQuickRpc
} from '../../shared/agents/agents-contract'
import type { AgentsAccess } from './agents-access'
import { AgentsError } from './agents-error'
import type { AgentActor, AgentFloorLite } from './agents-ports'
import type { AgentsRepository } from './agents-repository'
import type { AgentsUsers } from './agents-users'
import { floorTags } from './agents-quick-routing'
import { str, num, limitOf, offsetOf, cursorOf, type Row } from './agents-values'

export type QuickRequest = AgentQuickInput & { fingerprint: string }
export type QuickPosition = { throughSessionId: string; afterSequence: number }

export function quickRequest(input: AgentQuickInput): QuickRequest {
  const text = input.text.trim()
  if (!text || text.length > 20_000 || !input.requestKey?.trim() || input.requestKey.length > 200) {
    throw new AgentsError(
      'invalid_argument',
      'A question up to 20,000 characters and a request key are required.'
    )
  }
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([input.instanceId, input.floorId, input.home === true, text]))
    .digest('hex')
  return { ...input, text, fingerprint }
}

function target(row: Row): AgentQuickTarget {
  return {
    assignmentId: str(row.assignment_id),
    chatId: str(row.chat_id),
    chatName: str(row.chat_name),
    ...(row.floor_id != null ? { floorId: str(row.floor_id), floorName: str(row.floor_name) } : {})
  }
}

export class AgentsQuickStore {
  constructor(
    private readonly repo: AgentsRepository,
    private readonly access: AgentsAccess,
    private readonly users: AgentsUsers
  ) {}

  floors(actor: AgentActor, instanceId: string): AgentFloorLite[] {
    this.access.authorizeChatGroup(actor, { instanceId })
    const owner = this.users.actorOf(str(this.access.instanceRow(actor, instanceId).owner_user_id))
    if (!owner) {
      throw new AgentsError('not_found', 'Agent not found.')
    }
    const available: AgentFloorLite[] = []
    for (const row of this.repo.db
      .prepare(
        "SELECT floor_id FROM agents_floor_link WHERE instance_id = ? AND state = 'linked' ORDER BY floor_name COLLATE NOCASE, floor_id"
      )
      .all(instanceId)) {
      const id = str(row.floor_id)
      const floor = this.users.floorFor(id, actor)
      if (floor && (actor.userId === owner.userId || this.users.floorFor(id, owner))) {
        available.push({ id, name: floor.name })
      }
    }
    return available
  }

  previous(actor: AgentActor, input: QuickRequest): AgentQuickTarget | null {
    const row = this.repo.db
      .prepare('SELECT * FROM agents_quick WHERE actor_id = ? AND request_key = ?')
      .get(actor.userId, input.requestKey)
    if (!row) {
      return null
    }
    if (input.fingerprint !== row.fingerprint || row.instance_id !== input.instanceId) {
      throw new AgentsError(
        'request_key_conflict',
        'That request key was used for a different question.'
      )
    }
    const found = target(row)
    this.access.authorizeChatGroup(actor, { instanceId: input.instanceId, floorId: found.floorId })
    return found
  }

  /** Persist before delivery so a dropped connection or restart cannot assign the question twice. */
  reserve(
    actor: AgentActor,
    input: QuickRequest,
    chat: AgentChatInstance,
    floor: AgentFloorLite | undefined,
    position: QuickPosition
  ) {
    const assignmentId = randomUUID()
    const now = this.repo.ports.now()
    const messageId = mintAgentSessionOperationId(now)
    const owner = createHash('sha256').update(actor.userId).digest('hex')
    const key = `users/${owner}/quick/${assignmentId}.txt`
    this.repo.store.put(key, input.text)
    this.repo.db
      .prepare(`
      INSERT INTO agents_quick (assignment_id, actor_id, request_key, fingerprint, instance_id,
        floor_id, floor_name, chat_id, chat_name, session_id, after_sequence, message_id,
        question_key, delivery, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sending', ?)`)
      .run(
        assignmentId,
        actor.userId,
        input.requestKey,
        input.fingerprint,
        input.instanceId,
        floor?.id ?? null,
        floor?.name ?? null,
        chat.chatId,
        chat.name,
        position.throughSessionId,
        position.afterSequence,
        messageId,
        key,
        now
      )
    return { assignmentId, messageId }
  }

  delivered(assignmentId: string, sent: boolean): void {
    this.repo.db
      .prepare('UPDATE agents_quick SET delivery = ? WHERE assignment_id = ?')
      .run(sent ? 'sent' : 'failed', assignmentId)
  }

  private question(row: Row): string {
    const text = this.repo.store.getText(str(row.question_key))
    if (text === null) {
      throw new AgentsError('unavailable', 'An original Quick question is unavailable.')
    }
    return text
  }

  locate(actor: AgentActor, input: AgentsQuickRpc['agents.quick.status'][0]) {
    const row = this.repo.db
      .prepare(
        'SELECT * FROM agents_quick WHERE assignment_id = ? AND instance_id = ? AND actor_id = ?'
      )
      .get(input.assignmentId, input.instanceId, actor.userId)
    if (!row) {
      throw new AgentsError('not_found', 'Quick question not found.')
    }
    const group = { instanceId: input.instanceId, floorId: target(row).floorId }
    this.access.authorizeChatGroup(actor, group)
    return {
      group,
      delivery: row.delivery,
      anchor: {
        chatId: str(row.chat_id),
        messageId: str(row.message_id),
        sentText: floorTags(this.question(row)).message,
        throughSessionId: str(row.session_id),
        afterSequence: num(row.after_sequence)
      }
    }
  }

  list(
    actor: AgentActor,
    input: AgentsQuickRpc['agents.quick.list'][0]
  ): AgentPage<AgentQuickEntry> {
    const visible = this.floors(actor, input.instanceId).map((f) => f.id)
    const args = [actor.userId, input.instanceId, JSON.stringify(visible)]
    const from = `FROM agents_quick WHERE actor_id = ? AND instance_id = ?
      AND (floor_id IS NULL OR floor_id IN (SELECT value FROM json_each(?)))`
    const total = num(this.repo.db.prepare(`SELECT COUNT(*) AS n ${from}`).get(...args)?.n)
    const offset = offsetOf(input.cursor)
    const items = this.repo.db
      .prepare(`SELECT * ${from} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`)
      .all(...args, limitOf(input.limit), offset)
      .map((row) => ({ ...target(row), text: this.question(row), createdAt: num(row.created_at) }))
    const after = offset + items.length
    return { items, total, ...(after < total ? { nextCursor: cursorOf(after) } : {}) }
  }
}
