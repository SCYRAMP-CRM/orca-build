import type {
  AgentChatInstance,
  AgentQuickInput,
  AgentQuickResult,
  AgentQuickStatus,
  AgentsQuickRpc
} from '../../shared/agents/agents-contract'
import type { AgentJournalTypedBy } from '../../shared/agent-session/journal/agent-journal-typed-by'
import type { AgentsAccess } from './agents-access'
import type { AgentsChats } from './agents-chats'
import { AgentsError } from './agents-error'
import type { AgentsLegacy } from './agents-legacy'
import type { AgentActor } from './agents-ports'
import { quickDestination } from './agents-quick-routing'
import { AgentsQuickStore, quickRequest, type QuickRequest } from './agents-quick-store'
import type { AgentsRepository } from './agents-repository'
import type { AgentsUsers } from './agents-users'

type Guard = Awaited<ReturnType<NonNullable<AgentsRepository['ports']['chats']['prepareMerge']>>>

export class AgentsQuick {
  private readonly store: AgentsQuickStore
  private readonly active = new Map<
    string,
    { fingerprint: string; result: Promise<AgentQuickResult> }
  >()
  private readonly delivering = new Set<string>()

  constructor(
    private readonly repo: AgentsRepository,
    private readonly access: AgentsAccess,
    private readonly chats: AgentsChats,
    private readonly legacy: AgentsLegacy,
    users: AgentsUsers
  ) {
    this.store = new AgentsQuickStore(repo, access, users)
  }

  private ensureMapped(instanceId: string): void {
    if (!this.repo.db.prepare('SELECT 1 FROM agents_instance WHERE bot_id = ?').get(instanceId)) {
      this.legacy.catchUp()
    }
  }

  async ask(
    actor: AgentActor,
    input: AgentQuickInput,
    typedBy?: AgentJournalTypedBy
  ): Promise<AgentQuickResult> {
    const request = quickRequest(input)
    this.ensureMapped(input.instanceId)
    this.access.authorizeChatGroup(actor, { instanceId: input.instanceId })
    const key = JSON.stringify([actor.userId, input.requestKey])
    const old = this.active.get(key)
    if (old && old.fingerprint !== request.fingerprint) {
      throw new AgentsError(
        'request_key_conflict',
        'That request key was used for a different question.'
      )
    }
    const previous = this.store.previous(actor, request)
    if (previous) {
      return { status: 'assigned', ...previous }
    }
    const result = old?.result ?? this.assign(actor, request, typedBy)
    if (!old) {
      this.active.set(key, { fingerprint: request.fingerprint, result })
    }
    try {
      const outcome = await result
      if (outcome.status === 'clarify') {
        return { status: 'clarify', floors: this.store.floors(actor, input.instanceId) }
      }
      this.access.authorizeChatGroup(actor, {
        instanceId: input.instanceId,
        floorId: outcome.status === 'assigned' ? outcome.floorId : undefined
      })
      return outcome
    } finally {
      if (!old) {
        this.active.delete(key)
      }
    }
  }

  private async assign(
    actor: AgentActor,
    request: QuickRequest,
    typedBy?: AgentJournalTypedBy
  ): Promise<AgentQuickResult> {
    const { instanceId } = request
    const selected = quickDestination(request, this.store.floors(actor, instanceId))
    if (selected.status === 'clarify') {
      return selected
    }
    const { floor, message } = selected
    const floorId = floor?.id
    const bot = this.access.authorizeChatGroup(actor, { instanceId, floorId })
    const { prepareMerge, quickReply } = this.repo.ports.chats
    if (!prepareMerge || !quickReply) {
      throw new AgentsError('unavailable', 'Quick is not available on this host.')
    }
    const group = this.repo.chats.page(
      bot,
      floorId ? 'lead' : 'home',
      floorId,
      0,
      Number.MAX_SAFE_INTEGER
    )
    const ordered = group.items.toSorted(
      (a, b) => Number(b.persisted) - Number(a.persisted) || a.ordinal - b.ordinal
    )
    for (const candidate of ordered) {
      const { chatId } = candidate
      if (this.busy(chatId)) {
        continue
      }
      const release = this.repo.holdSend(chatId)
      try {
        await (candidate.persisted
          ? this.repo.exec.ensureInForce(instanceId)
          : this.chats.openChat(actor, { chatId }))
        const workerIds = this.workers(candidate)
        const validate = await prepareMerge([chatId, ...workerIds], [], chatId)
        const reservation = this.repo.transaction(() => {
          const previous = this.store.previous(actor, request)
          if (previous) {
            return { previous }
          }
          const chat = this.verify(actor, candidate)
          if (!request.home && !request.floorId) {
            const latest = quickDestination(request, this.store.floors(actor, instanceId))
            if (latest.status !== 'ready' || latest.floor?.id !== floorId) {
              return { clarify: true as const }
            }
          }
          const position = this.position(chat, workerIds, validate)
          if (!position) {
            return null
          }
          const saved = this.store.reserve(actor, request, chat, floor, position)
          return { saved }
        })
        if (!reservation) {
          continue
        }
        if (reservation.clarify) {
          return { status: 'clarify', floors: this.store.floors(actor, instanceId) }
        }
        if (reservation.previous) {
          return { status: 'assigned', ...reservation.previous }
        }
        const { assignmentId, messageId } = reservation.saved
        this.delivering.add(assignmentId)
        try {
          await this.repo.ports.chats.send({
            actor,
            botId: instanceId,
            chatId,
            text: message,
            messageId,
            typedBy,
            beforeDelivery: () => Boolean(this.verify(actor, candidate))
          })
          this.store.delivered(assignmentId, true)
        } catch {
          // Admission can complete before its acknowledgement is lost. Keep this exact recipient.
          this.store.delivered(assignmentId, false)
        } finally {
          this.delivering.delete(assignmentId)
        }
        return {
          status: 'assigned',
          assignmentId,
          chatId,
          chatName: candidate.name,
          ...(floor ? { floorId: floor.id, floorName: floor.name } : {})
        }
      } finally {
        release()
      }
    }
    return { status: 'busy' }
  }

  private busy(id: string): boolean {
    return this.repo.chatLocks.has(id) || this.repo.sendingChats.has(id)
  }

  private workers(chat: AgentChatInstance): string[] {
    if (!chat.floorId) {
      return []
    }
    return this.repo.chats
      .assignedWorkers(chat.instanceId, chat.floorId, [chat.chatId])
      .filter((worker) => worker.persisted)
      .map((worker) => worker.chatId)
  }

  private position(chat: AgentChatInstance, workerIds: string[], read: Guard) {
    const { chatId, instanceId, floorId } = chat
    if (this.repo.chatLocks.has(chatId) || this.repo.sendingChats.get(chatId) !== 1) {
      return null
    }
    if (
      JSON.stringify(workerIds) !== JSON.stringify(this.workers(chat)) ||
      workerIds.some((id) => this.busy(id) || read(id).busy)
    ) {
      return null
    }
    const dispatches = this.repo.ports.chats.dispatches?.(
      this.repo.chats.dispatchLeads(instanceId, floorId)
    )
    if (dispatches?.some((run) => run.chatId === chatId && !run.settled)) {
      return null
    }
    const state = read(chatId)
    const throughSessionId = state.throughSessionId ?? chatId
    if (
      state.busy ||
      !Number.isSafeInteger(state.throughSequence) ||
      state.throughSequence < 0 ||
      (this.repo.ports.chats.rootOf?.(throughSessionId) ?? throughSessionId) !== chatId
    ) {
      return null
    }
    return { throughSessionId, afterSequence: state.throughSequence }
  }

  private verify(actor: AgentActor, candidate: AgentChatInstance): AgentChatInstance {
    this.access.authorizeChatGroup(actor, candidate)
    const { chatId, instanceId } = candidate
    const current = this.repo.chats.find(chatId, instanceId)
    const location = this.repo.ports.chats.locationOf(chatId)
    if (
      !current ||
      current.chatId !== chatId ||
      !current.persisted ||
      current.role !== candidate.role ||
      current.floorId !== candidate.floorId ||
      this.repo.chats.isRetired(chatId) ||
      (location && current.workspaceId !== location)
    ) {
      throw new AgentsError('unavailable', 'The chat changed. Choose the destination again.')
    }
    return current
  }

  list(actor: AgentActor, input: AgentsQuickRpc['agents.quick.list'][0]) {
    this.ensureMapped(input.instanceId)
    return this.store.list(actor, input)
  }

  async status(
    actor: AgentActor,
    input: AgentsQuickRpc['agents.quick.status'][0]
  ): Promise<AgentQuickStatus> {
    const { group, delivery, anchor } = this.store.locate(actor, input)
    if (this.delivering.has(input.assignmentId)) {
      return { status: 'pending' }
    }
    const reply = await this.repo.ports.chats.quickReply?.(anchor)
    this.access.authorizeChatGroup(actor, group)
    if (!reply) {
      throw new AgentsError('unavailable', 'Quick replies are not available on this host.')
    }
    if (reply.status === 'pending' && delivery !== 'sent') {
      return {
        status: 'failed',
        message: 'Delivery could not be confirmed. Check the assigned chat before retrying.'
      }
    }
    if (reply.status === 'complete' && reply.reply.role !== 'assistant') {
      throw new AgentsError('unavailable', 'The reply could not be verified.')
    }
    return reply
  }
}
