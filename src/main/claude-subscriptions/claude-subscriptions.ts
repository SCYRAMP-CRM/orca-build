// This server's one set of team subscriptions: the owner's, from the CRM, for the owner's chats. The CRM sign-in is the
// one Orca already holds in memory for the owner (local-entry); nothing here asks for, keeps or saves another.

import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ClaudeStreamJsonLaunch } from '../claude/claude-stream-json-connection'
import {
  CLAUDE_CLI_FLAG_PROBE_KILL_AFTER_MS,
  CLAUDE_SUBSCRIPTION_TOKEN_ISOLATION,
  type ClaudeCliFlagCheck
} from '../claude/cli-capabilities/claude-cli-flag-support'
import type { StructuredAgentSessionAdapter } from '../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import { ClaudeChatSubscriptions } from './claude-chat-subscriptions'
import { fileClaudeSubscriptionSourceStore } from './claude-subscription-source-store'
import { ClaudeSubscriptionBrokerClient } from './claude-subscription-broker-client'
import { ClaudeSubscriptionEvents } from './claude-subscription-events'
import { ClaudeSubscriptionPasses } from './claude-subscription-pass'
import { claudeSubscriptionPreferredClient } from './claude-subscription-preferred'
import { ClaudeSubscriptionPreferredChoice } from './claude-subscription-preferred-choice'
import { claudeSubscriptionFrame } from './claude-subscription-frames'
import { claudeSubscriptionHostActions } from './claude-subscription-host-actions'
import {
  claudeLaunchCanTakeSubscription,
  claudeLaunchWithSubscription
} from './claude-subscription-launch'
import { isKnowledgeModel, KnowledgeClaudeDoor } from './knowledge-claude-door'
import { VoiceClaudeTalks } from './voice-claude-talks'
import { defaultVoiceClaudeProgram } from './voice-claude-reply'
import { getLocalEntry } from '../runtime/rpc/transports/websocket/local-entry/local-entry-instance'

/** One pass per sign-in for everything on this server that borrows a subscription (the chats and the voice). */
const claudeSubscriptionPasses = new ClaudeSubscriptionPasses()

function createClaudeChatSubscriptions(): ClaudeChatSubscriptions {
  const owner = () => getLocalEntry()?.ownerCrmState() ?? { credential: null, waiting: false }
  const passes = claudeSubscriptionPasses
  const credential = async () => (await owner()).credential
  return new ClaudeChatSubscriptions({
    owner,
    broker: new ClaudeSubscriptionBrokerClient({
      fetch: (input, init) => fetch(input, init),
      credential,
      passes
    }),
    forgetPass: (id) => passes.drop(id),
    resumePass: (id) => passes.resume(id),
    events: ({ onEvent, onNotAllowed }) =>
      new ClaudeSubscriptionEvents({
        onNotAllowed,
        fetch: (input, init) => fetch(input, init),
        credential,
        computer: hostname,
        passes,
        onEvent
      }),
    now: Date.now,
    computer: hostname,
    sources: fileClaudeSubscriptionSourceStore(() => process.env.ORCA_USER_DATA ?? null)
  })
}

export const claudeSubscriptions = createClaudeChatSubscriptions()

/** The voice's Claude talks: a subscription for the signed-in owner, borrowed like a chat's, for each reply the voice service asks for. */
export const voiceClaudeTalks = new VoiceClaudeTalks({
  owner: () => getLocalEntry()?.ownerCrmState() ?? { credential: null, waiting: false },
  source: () => claudeSubscriptions.source,
  passes: claudeSubscriptionPasses,
  computer: hostname,
  reply: {
    program: defaultVoiceClaudeProgram,
    workDir: join(process.env.ORCA_USER_DATA ?? tmpdir(), 'voice-claude')
  }
})

/**
 * The knowledge tree's overnight worker asks through its own door (knowledge-claude-door.ts), shut unless this computer's file asks for it.
 * It has a talk of its own, so a night's run and the owner's voice call never end each other.
 */
export const knowledgeClaudeTalks = new VoiceClaudeTalks({
  owner: () => getLocalEntry()?.ownerCrmState() ?? { credential: null, waiting: false },
  source: () => claudeSubscriptions.source,
  passes: claudeSubscriptionPasses,
  computer: hostname,
  mayUse: isKnowledgeModel,
  leaseName: 'knowledge',
  replyTimeoutMs: 5 * 60_000,
  onReplyEnd: (use, full) => knowledgeClaudeDoor.replyEnded(use, full),
  reply: {
    program: defaultVoiceClaudeProgram,
    workDir: join(process.env.ORCA_USER_DATA ?? tmpdir(), 'knowledge-claude')
  }
})

export const knowledgeClaudeDoor = new KnowledgeClaudeDoor({
  folder: () => process.env.ORCA_USER_DATA ?? null,
  talks: () => knowledgeClaudeTalks,
  callIsOn: () => voiceClaudeTalks.isOn
})

/** The person's choice of subscription: whether they may make it, and saving it in the CRM. */
export const claudeSubscriptionChoice = new ClaudeSubscriptionPreferredChoice({
  client: claudeSubscriptionPreferredClient({ fetch: (input, init) => fetch(input, init) }),
  credential: async () => (await getLocalEntry()?.ownerCrmState())?.credential ?? null,
  status: (chatId, fresh) => claudeSubscriptions.status(chatId, fresh),
  now: Date.now
})

let endedWatch: (() => void) | undefined

/** Called once the server knows its chats; until then no chat takes a subscription. */
export function bindClaudeSubscriptionChats(startedByOwner: (sessionId: string) => boolean): void {
  claudeSubscriptions.bindHost(claudeSubscriptionHostActions(startedByOwner))
  // Once, however often the host is installed: the owner's sign-in ending gives the chats' leases back.
  endedWatch ??= getLocalEntry()?.onSessionEnded((ended) => {
    void claudeSubscriptions.signInEnded(ended).catch(() => {})
    void voiceClaudeTalks.signInEnded(ended).catch(() => {})
    void knowledgeClaudeTalks.signInEnded(ended).catch(() => {})
  })
  knowledgeClaudeDoor.begin()
}

/** The connection launch for a chat's new agent: with a subscription's token, or as it was. */
export async function claudeConnectionLaunchForChat(
  sessionId: string,
  launch: ClaudeStreamJsonLaunch,
  facts: { configuredProgram?: string; claudeConfigDir: string; cliFlag: ClaudeCliFlagCheck }
): Promise<ClaudeStreamJsonLaunch> {
  const token = await claudeSubscriptions.tokenForLaunch(sessionId, async () => {
    const usable = await claudeLaunchCanTakeSubscription({
      env: launch.env,
      options: launch.options,
      ...(facts.configuredProgram ? { configuredProgram: facts.configuredProgram } : {}),
      claudeConfigDir: facts.claudeConfigDir
    })
    if (!usable) {
      return 'not-covered'
    }
    // Only a CLI checked to keep the token from its own tools and hooks may be handed one.
    const isolated = await facts.cliFlag(
      CLAUDE_SUBSCRIPTION_TOKEN_ISOLATION,
      CLAUDE_CLI_FLAG_PROBE_KILL_AFTER_MS
    )
    return isolated === 'supported' ? 'yes' : 'claude-too-old'
  })
  return token ? claudeLaunchWithSubscription(launch, token) : launch
}

/** Reads a chat's Claude output. `ownAccountUsage` counts the person's own account's limits, which
 *  a subscription chat's output says nothing about. Either way the chat's use label hears it. */
export function observeClaudeSubscriptionMessage(
  sessionId: string,
  message: Record<string, unknown>,
  ownAccountUsage: ((message: Record<string, unknown>) => void) | undefined
): void {
  if (!claudeSubscriptions.runsOnSubscription(sessionId)) {
    ownAccountUsage?.(message)
  }
  const frame = claudeSubscriptionFrame(message)
  if (frame) {
    claudeSubscriptions.observe(sessionId, frame)
  }
}

/** A kept agent's launch check, which also replaces an agent whose subscription has changed. */
export function withClaudeSubscriptionOutdated(
  sessionId: string,
  toolsOutgrown: () => ReturnType<NonNullable<StructuredAgentSessionAdapter['keptLaunchOutgrown']>>
): ReturnType<NonNullable<StructuredAgentSessionAdapter['keptLaunchOutgrown']>> {
  return claudeSubscriptions
    .agentOutdated(sessionId)
    .then((outdated) => (outdated ? true : toolsOutgrown()))
}
