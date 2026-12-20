import { registerBotSatelliteWorkspace } from '../../shared/bots/bot-homes'
import type {
  AgentChatInstance,
  AgentsChatRpc,
  AgentChatView,
  AgentPage
} from '../../shared/agents/agents-contract'
import type { AgentJournalTypedBy } from '../../shared/agent-session/journal/agent-journal-typed-by'
import { AgentsError } from './agents-error'
import type { AgentActor } from './agents-ports'
import { limitOf, offsetOf, cursorOf } from './agents-values'
import type { AgentsRepository } from './agents-repository'
import type { AgentsUsers } from './agents-users'
import type { AgentsAccess } from './agents-access'
import type { AgentsLegacy } from './agents-legacy'
import type { AgentsFloorLinks } from './agents-floor-links'
import type { AgentsFloorChats } from './agents-floor-chats'

export class AgentsChats {
  constructor(
    private readonly repo: AgentsRepository,
    private readonly users: AgentsUsers,
    private readonly access: AgentsAccess,
    private readonly legacy: AgentsLegacy,
    private readonly floors: AgentsFloorLinks,
    private readonly floorChats: AgentsFloorChats
  ) {}

  private authorizeChat(actor: AgentActor, chatId: string, history = false): AgentChatInstance {
    const chat = this.repo.chats.find(chatId)
    if (!chat) {
      throw new AgentsError('not_found', 'Chat not found.')
    }
    if (this.repo.chats.isRetired(chat.chatId)) {
      if (!history) {
        throw new AgentsError('not_found', 'Chat not found.')
      }
      this.access.authorizeChatGroup(actor, chat)
    } else {
      this.access.chatBot(actor, chat.instanceId, chat.floorId)
    }
    if (chat.leadChatId) {
      const lead = this.repo.chats.find(chat.leadChatId, chat.instanceId)
      if (
        lead?.role !== 'lead' ||
        lead.floorId !== chat.floorId ||
        this.repo.chats.isRetired(lead.chatId)
      ) {
        throw new AgentsError('not_found', 'Lead chat not found.')
      }
    }
    return chat
  }

  private chatGroup(actor: AgentActor, input: AgentsChatRpc['agents.chat.list'][0]) {
    const floorId = input.floorId || input.projectId ? this.floors.floorIdOf(input) : undefined
    const role = input.role ?? (floorId ? 'lead' : 'home')
    if ((role === 'home') !== !floorId) {
      throw new AgentsError('invalid_argument', 'Only leads and workers take a Floor.')
    }
    if (
      !this.repo.db.prepare('SELECT 1 FROM agents_instance WHERE bot_id = ?').get(input.instanceId)
    ) {
      this.legacy.catchUp()
    }
    const bot = this.access.chatBot(actor, input.instanceId, floorId)
    // Earlier legacy mappings wrote only a link. Give it the same stable main chat before a second lead.
    if (floorId && !this.floors.chatRow(bot.id, floorId)) {
      this.floors.linkFloorOnly(bot.id, floorId, this.users.floorFor(floorId, actor)!.name)
    }
    return { bot, role, floorId }
  }

  listChats(
    actor: AgentActor,
    input: AgentsChatRpc['agents.chat.list'][0]
  ): AgentPage<AgentChatInstance> {
    const { bot, role, floorId } = this.chatGroup(actor, input)
    const offset = offsetOf(input.cursor)
    const page = this.repo.chats.page(bot, role, floorId, offset, limitOf(input.limit))
    const after = offset + page.items.length
    return { ...page, ...(after < page.total ? { nextCursor: cursorOf(after) } : {}) }
  }

  async createChat(
    actor: AgentActor,
    input: AgentsChatRpc['agents.chat.create'][0]
  ): Promise<AgentChatInstance> {
    const { bot, role, floorId } = this.chatGroup(actor, input)
    const name = input.name?.trim()
    const leadChatId = input.leadChatId
    if (
      (role === 'worker') !== Boolean(leadChatId) ||
      (input.name !== undefined && (!name || name.length > 120))
    ) {
      throw new AgentsError(
        'invalid_argument',
        'A worker needs a lead. Chat names may have up to 120 characters.'
      )
    }
    if (leadChatId) {
      const lead = this.authorizeChat(actor, leadChatId)
      if (
        lead.role !== 'lead' ||
        lead.chatId !== leadChatId ||
        lead.instanceId !== bot.id ||
        lead.floorId !== floorId
      ) {
        throw new AgentsError('not_found', 'Lead chat not found on this Floor.')
      }
    }
    const scope = { instanceId: bot.id, role, floorId, leadChatId }
    return this.repo.idempotent(
      actor,
      'chat.create',
      input.requestKey,
      { ...scope, name },
      async ({ remember }) =>
        this.repo.transaction(() => {
          const chatId = this.repo.chats.reserve(scope, name)
          remember(chatId)
          return chatId
        }),
      (id) => this.authorizeChat(actor, id)
    )
  }

  private async openMainHome(
    actor: AgentActor,
    instanceId: string,
    expectedId?: string
  ): Promise<AgentChatInstance> {
    const bot = this.access.chatBot(actor, instanceId)
    if (expectedId && bot.chatSessionId !== expectedId) {
      throw new AgentsError('unavailable', 'This Home chat is no longer available.')
    }
    const id = await this.repo.ports.bots.ensureHome(instanceId)
    const chat = this.authorizeChat(actor, id)
    if (
      chat.instanceId !== instanceId ||
      !chat.main ||
      chat.role !== 'home' ||
      chat.floorId ||
      chat.chatId !== id ||
      (expectedId && expectedId !== id)
    ) {
      throw new AgentsError('unavailable', 'This Home chat is no longer available.')
    }
    return chat
  }

  async openChat(
    actor: AgentActor,
    input: AgentsChatRpc['agents.chat.open'][0]
  ): Promise<AgentChatInstance> {
    if ('instanceId' in input) {
      const { bot } = this.chatGroup(actor, input)
      await this.repo.exec.ensureInForce(bot.id)
      return this.openMainHome(actor, bot.id)
    }
    const chat = this.authorizeChat(actor, input.chatId)
    if (chat.main) {
      if (!chat.floorId) {
        await this.repo.exec.ensureInForce(chat.instanceId)
        return this.openMainHome(actor, chat.instanceId, chat.chatId)
      }
      await this.floorChats.openFloorChat(actor, {
        instanceId: chat.instanceId,
        floorId: chat.floorId
      })
      return this.authorizeChat(actor, input.chatId)
    }
    const { instanceId, floorId, chatId } = chat
    if (chat.leadChatId && !this.authorizeChat(actor, chat.leadChatId).persisted) {
      await this.openChat(actor, { chatId: chat.leadChatId })
    }
    const prior = this.repo.chatLocks.get(chatId)
    const run = (async () => {
      await prior?.catch(() => undefined)
      const bot = this.access.chatBot(actor, instanceId, floorId)
      await this.repo.exec.ensureInForce(instanceId)
      const latest = this.authorizeChat(actor, chatId)
      let workspaceKey = latest.workspaceId
      const stored = this.repo.ports.chats.locationOf(chatId)
      if (stored && stored !== workspaceKey) {
        throw new AgentsError('unavailable', 'This chat belongs to a different workspace.')
      }
      const floorName = floorId ? this.users.floorFor(floorId, actor)!.name : null
      const title = floorName ? `${floorName} · ${latest.name}` : latest.name
      if (!workspaceKey) {
        const made = await this.repo.ports.workspaces.ensureFloorWorkspace({
          bot,
          floorId,
          floorName: title
        })
        this.repo.db
          .prepare(
            'UPDATE agents_parallel_chat SET folder_workspace_id = ? WHERE chat_id = ? AND folder_workspace_id IS NULL'
          )
          .run(made.folderWorkspaceId, chatId)
        workspaceKey = this.authorizeChat(actor, chatId).workspaceId!
      }
      registerBotSatelliteWorkspace(instanceId, workspaceKey)
      if (stored && latest.persisted) {
        return
      }
      const done = await this.repo.ports.chats.ensureFloorChat({
        bot,
        floorId,
        floorName: title,
        chatId,
        actor,
        workspaceKey
      })
      if (!done.persisted) {
        throw new AgentsError('unavailable', 'This chat could not be opened.')
      }
      this.repo.db
        .prepare('UPDATE agents_parallel_chat SET persisted = 1 WHERE chat_id = ?')
        .run(chatId)
    })()
    this.repo.chatLocks.set(chatId, run)
    try {
      await run
    } finally {
      if (this.repo.chatLocks.get(chatId) === run) {
        this.repo.chatLocks.delete(chatId)
      }
    }
    return this.authorizeChat(actor, input.chatId)
  }

  async chatView(
    actor: AgentActor,
    input: { chatId: string; after?: string; limit?: number }
  ): Promise<AgentChatView> {
    const chat = this.authorizeChat(actor, input.chatId, true)
    const read = await this.repo.ports.chats.read({
      chatId: chat.chatId,
      ...(input.after ? { after: input.after } : {}),
      limit: Math.min(Math.max(Math.trunc(input.limit ?? 100) || 100, 1), 300)
    })
    const auth = this.authorizeChat(actor, input.chatId, true)
    return {
      chatId: input.chatId,
      ...(this.repo.chats.isRetired(auth.chatId)
        ? { retiredInto: this.repo.chats.redirected(auth.chatId) }
        : {}),
      role: auth.role,
      ...(auth.floorId ? { floorName: this.users.floorFor(auth.floorId, actor)?.name } : {}),
      instanceId: auth.instanceId,
      instanceName: this.repo.ports.bots.get(auth.instanceId)!.name,
      name: auth.name,
      floorId: auth.floorId ?? null,
      messages: read.messages,
      running: read.running,
      next: read.next,
      empty: read.messages.length === 0 && !input.after
    }
  }

  async sendChat(
    actor: AgentActor,
    input: { chatId: string; text: string; requestKey: string },
    typedBy?: AgentJournalTypedBy
  ): Promise<{ accepted: true; chatId: string }> {
    const text = input.text?.trim()
    if (!text || text.length > 20_000) {
      throw new AgentsError('invalid_argument', 'A message of up to 20,000 characters is required.')
    }
    return this.repo.idempotent(
      actor,
      'chat.send',
      input.requestKey,
      { c: input.chatId, t: text },
      async () => {
        const { chatId } = this.authorizeChat(actor, input.chatId)
        const release = this.repo.holdSend(chatId)
        try {
          const auth = await this.openChat(actor, { chatId: input.chatId })
          if (!auth.persisted || auth.chatId !== chatId) {
            throw new AgentsError('unavailable', 'The chat is not ready yet.')
          }
          this.authorizeChat(actor, input.chatId)
          await this.repo.ports.chats.send({
            actor,
            botId: auth.instanceId,
            chatId: auth.chatId,
            text,
            typedBy,
            messageId: this.repo.sendOperationId(actor.userId, input.requestKey),
            beforeDelivery: () => {
              this.authorizeChat(actor, input.chatId)
              return this.users.bindingCurrent(actor)
            }
          })
        } finally {
          release()
        }
        return input.chatId
      },
      (id) => {
        this.authorizeChat(actor, id)
        return { accepted: true as const, chatId: id }
      }
    )
  }
}
