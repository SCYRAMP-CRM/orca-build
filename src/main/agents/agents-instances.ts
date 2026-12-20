import type { AgentInstanceSummary, AgentPage } from '../../shared/agents/agents-contract'
import type { AgentActor } from './agents-ports'
import { str, num, nullableStr, limitOf, offsetOf, cursorOf, like } from './agents-values'
import type { Row } from './agents-values'
import type { AgentsRepository } from './agents-repository'
import type { AgentsUsers } from './agents-users'
import type { AgentsAccess } from './agents-access'
import type { AgentsLegacy } from './agents-legacy'

export class AgentsInstances {
  constructor(
    private readonly repo: AgentsRepository,
    private readonly users: AgentsUsers,
    private readonly access: AgentsAccess,
    private readonly legacy: AgentsLegacy
  ) {}

  instanceSummary(actor: AgentActor, row: Row): AgentInstanceSummary {
    const grants = this.access.grantedLinks(actor)
    const botId = str(row.bot_id)
    const bot = this.repo.ports.bots.get(botId)
    const tpl = this.access.visibleTemplate(actor, nullableStr(row.template_id))
    const templateId = tpl ? str(tpl.id) : null
    return {
      id: botId,
      name: bot?.name ?? str(row.name),
      engine: bot?.agent ?? str(row.engine),
      templateId,
      templateName: tpl ? str(tpl.name) : null,
      templateVersion: !tpl || row.template_version == null ? null : num(row.template_version),
      creatorUserId: str(row.creator_user_id),
      ownerUserId: str(row.owner_user_id),
      creatorName: this.users.userName(str(row.creator_user_id)),
      ownerName: this.users.userName(str(row.owner_user_id)),
      floorCount: num(
        this.repo.db
          .prepare(
            `SELECT COUNT(*) AS n FROM agents_floor_link WHERE instance_id = ? AND state = 'linked' AND ${grants.sql}`
          )
          .get(botId, ...grants.args)?.n
      ),
      openIssueCount: num(
        this.repo.db
          .prepare(
            `SELECT COUNT(*) AS n FROM items it JOIN agents_issue a ON a.item_uid = it.uid
             WHERE it.owner_bot_id = ? AND it.status NOT IN ('done','canceled')`
          )
          .get(botId)?.n
      ),
      homeChatId:
        actor.role === 'owner' || actor.userId === row.owner_user_id
          ? (bot?.chatSessionId ?? null)
          : null,
      execution: templateId && num(row.legacy) === 0 ? this.repo.exec.view(botId) : null,
      createdAt: num(row.created_at),
      legacy: num(row.legacy) === 1
    }
  }

  listInstances(
    actor: AgentActor,
    input: {
      query?: string
      templateId?: string
      ownerUserId?: string
      mine?: boolean
      floorId?: string
      engine?: string
      limit?: number
      cursor?: string
    }
  ): AgentPage<AgentInstanceSummary> {
    this.users.requireCurrent(actor)
    this.legacy.catchUp()
    const v = this.access.instanceVisibleSql(actor)
    const where = [v.sql]
    const args: (string | number)[] = [...v.args]
    if (input.query?.trim()) {
      where.push(`i.name LIKE ? ESCAPE '\\'`)
      args.push(like(input.query.trim()))
    }
    if (input.templateId) {
      if (!this.access.visibleTemplate(actor, input.templateId)) {
        return { items: [], total: 0 }
      }
      where.push('i.template_id = ?')
      args.push(input.templateId)
    }
    if (input.mine) {
      where.push('i.owner_user_id = ?')
      args.push(actor.userId)
    } else if (input.ownerUserId) {
      where.push('i.owner_user_id = ?')
      args.push(input.ownerUserId)
    }
    if (input.engine) {
      where.push('i.engine = ?')
      args.push(input.engine)
    }
    if (input.floorId) {
      if (!this.users.floorFor(input.floorId, actor)) {
        return { items: [], total: 0 }
      }
      where.push(
        `EXISTS (SELECT 1 FROM agents_floor_link l WHERE l.instance_id = i.bot_id AND l.floor_id = ? AND l.state = 'linked')`
      )
      args.push(input.floorId)
    }
    const total = num(
      this.repo.db
        .prepare(`SELECT COUNT(*) AS n FROM agents_instance i WHERE ${where.join(' AND ')}`)
        .get(...args)?.n
    )
    const limit = limitOf(input.limit)
    const offset = offsetOf(input.cursor)
    const rows = this.repo.db
      .prepare(
        `SELECT i.* FROM agents_instance i WHERE ${where.join(' AND ')} ORDER BY i.name COLLATE NOCASE, i.bot_id LIMIT ? OFFSET ?`
      )
      .all(...args, limit, offset)
    return {
      items: rows.map((r) => this.instanceSummary(actor, r)),
      total,
      ...(offset + rows.length < total ? { nextCursor: cursorOf(offset + rows.length) } : {})
    }
  }

  getInstance(actor: AgentActor, instanceId: string): AgentInstanceSummary {
    this.users.requireCurrent(actor)
    this.legacy.catchUp()
    return this.instanceSummary(actor, this.access.instanceRow(actor, instanceId))
  }
}
