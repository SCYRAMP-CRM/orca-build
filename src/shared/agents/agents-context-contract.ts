export type SharedDecision = {
  topic: string
  text: string
  sourceChatId: string
  revision: string
}

type Target = { instanceId: string; chatId: string }
export type AgentsContextRpc = {
  'agents.context.list': [Target & { query?: string }, { decisions: SharedDecision[] }]
  'agents.context.save': [
    Target & { topic: string; text: string; expectedRevision: string | null },
    SharedDecision
  ]
  'agents.context.remove': [Target & { topic: string; expectedRevision: string }, { removed: true }]
}
