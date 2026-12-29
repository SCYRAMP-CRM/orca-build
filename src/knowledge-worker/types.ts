/** One record of a source as the worker keeps it: secret fields already gone, every text cleaned. */
export type Entry = {
  type: string
  id: string
  changed: string | null
  record: Record<string, unknown>
}

export type Section = 'documents' | 'tasks' | 'reports' | 'files' | 'crm' | 'steps' | 'history'

/** What ordinary code wants the tree to hold. `key` is where it comes from and never changes. */
export type NodePlan = {
  key: string
  name: string
  kind: 'thing' | 'person' | 'group' | 'document'
  /** Only the first place: after that Main belongs to the arranging and to people. */
  parent: string | null
  rel?: 'part' | 'step'
  after?: string
  note?: string
  facts: { key: string; text: string; from: { type: string; id: string }[]; at: string | null }[]
}
export type LinkPlan = {
  key: string
  node: string
  section: Section
  ref: {
    kind: 'file' | 'link' | 'b2' | 'crm' | 'orca_item' | 'chat' | 'node'
    id: string
    type?: string
  }
  title: string
  sub: string | null
  at: string | null
}
export type RelatedPlan = { a: string; b: string; label: string }
export type FigurePlan = {
  key: string
  name: string
  parent: string
  question: string
  query: {
    type: string
    sum: string | null
    where: Record<string, unknown>
    by: string | null
  }
}
export type Plan = {
  nodes: NodePlan[]
  links: LinkPlan[]
  related: RelatedPlan[]
  figures: FigurePlan[]
  /** Tasks whose record does not say where they belong. */
  looseTasks: { key: string; title: string; hint: string }[]
  /** Two records of one thing (a service and the program with the same name) share a node: the key of the second and of the first. */
  aliases: [string, string][]
  /** The stage and the first place of every project, remembered so that a project only moves when its stage does. */
  spots: { key: string; stage: string; parent: string }[]
}

/** A piece of text to understand, tied to where it was said. */
export type Unit = {
  key: string
  kind: 'note' | 'task' | 'text' | 'item' | 'chat'
  title: string
  text: string
  at: string
  /** The node it belongs to when the record says so. */
  node: string | null
  source: { kind: 'crm' | 'item' | 'chat'; ref: string; title: string }
  from: { type: string; id: string }[]
  private: boolean
}

/** What comes from outside as JSON: an answer of the engine, of Orca or of a model. Whoever takes it looks at each field. */
// oxlint-disable-next-line typescript/no-explicit-any -- SAFETY: the shapes differ by method; every use reads single fields and checks what it stores.
export type Loose = any

export type Engine = {
  call: <T = Loose>(method: string, params: Record<string, unknown>) => Promise<T>
}

export type ClaudeAnswer = {
  text: string
  tokensIn: number
  tokensOut: number
  weekPercent: number | null
}
export type Claude = {
  /** The longest prompt it takes, in characters. */
  room: number
  /** The names of the two models, for the daily book. */
  models: { small: string; large: string }
  ask: (request: {
    model: 'small' | 'large'
    system: string
    prompt: string
  }) => Promise<ClaudeAnswer>
  end: () => Promise<void>
}

/** Raised where a run must stop for now and go on later; the words are for the log. */
export class StopForNow extends Error {}
