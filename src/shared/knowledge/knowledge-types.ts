// The shapes that cross the knowledge engine's edge; contract.md is the written form.
export type KnowledgeRel = 'part' | 'step'
export type KnowledgeRef = { id: string; name: string }
export type KnowledgeSection =
  | 'documents'
  | 'tasks'
  | 'reports'
  | 'files'
  | 'crm'
  | 'steps'
  | 'history'

export type KnowledgeCard = {
  id: string
  name: string
  kind: string
  parent: string | null
  rel: KnowledgeRel
  step: number | null
  order: string
  children: number
  below: number
  mark: null | 'moved' | 'yours' | 'new'
  main: KnowledgeRef | null
  ghost: boolean
  changedAt: string
  missing: string[]
  right: 'view' | 'add' | 'edit'
  shared: boolean
}

export type KnowledgeSource = {
  kind: 'typed' | 'voice' | 'chat' | 'crm' | 'file' | 'item' | 'ai'
  ref: string | null
  title: string | null
  at: string
}

export type KnowledgeFact = {
  id: string
  node: string
  text: string
  slot: string | null
  value: string | null
  by: string
  source: KnowledgeSource
  from: string
  until: string | null
  sure: number
  old: boolean
}

export type KnowledgeItemRef = {
  kind: 'file' | 'link' | 'b2' | 'crm' | 'orca_item' | 'chat' | 'node'
  id: string
  type?: string
  url?: string
}

export type KnowledgeItem = {
  id: string
  node: string
  section: KnowledgeSection
  title: string
  sub: string | null
  at: string | null
  ref: KnowledgeItemRef
  state: 'linked' | 'suggested'
  sure: number
}

export type KnowledgeStructure = {
  id: string
  name: string
  kind: 'main' | 'changes' | 'blank'
  owner: string
  placed: number
  notPlaced: number
}

export type KnowledgeCheck = {
  verdict: 'same' | 'unsure' | 'contradiction' | 'detail' | 'new'
  sure: number
  by: 'rule' | 'model'
  found: { node: KnowledgeRef; fact: string | null; text: string; path: string[]; why: string }[]
  place: { parent: KnowledgeRef; why: string } | null
}

export type KnowledgeFigures = {
  title: string
  rows: { label: string; value: number; unit: string | null; count: number }[]
  records: KnowledgeItem[]
  asOf: string
  changedSince: number | null
}

export type KnowledgeAnswer = {
  kind: 'answer' | 'choose' | 'open' | 'figures' | 'not_in_tree'
  text: string
  used: { node: string; fact: string | null; text: string; source: KnowledgeSource | null }[]
  light: string[]
  choices: KnowledgeCard[]
  open: { node: string; section: KnowledgeSection | null } | null
  figures: KnowledgeFigures | null
  nearest: KnowledgeCard[]
  asOf: string | null
}

/** Said aloud with nobody to check it: only 'sure' carries an answer. 'near' knows the thing, not the question. */
export type KnowledgeLookup = {
  verdict: 'sure' | 'near' | 'none'
  text: string
  /** The same for the voice: at most two sentences, in the words of the library. */
  say: string
  used: KnowledgeAnswer['used']
  about: KnowledgeRef | null
  asOf: string | null
  figures: KnowledgeFigures | null
}

export type KnowledgeQuestion = {
  id: string
  text: string
  /** The ways it was asked. */
  wordings: string[]
  state: 'open' | 'answered'
  times: number
  firstAt: string
  lastAt: string
  askedIn: 'call' | 'chat' | 'typed'
  node: KnowledgeRef | null
  answer: string | null
  fact: KnowledgeFact | null
}

export type KnowledgeHit = {
  card: KnowledgeCard
  path: KnowledgeRef[]
  why: 'name' | 'words' | 'spelling' | 'meaning'
  snippet: string | null
  in: 'node' | 'fact' | 'file' | 'record'
}

export type KnowledgeErrorCode =
  | 'bad_request'
  | 'not_found'
  | 'forbidden'
  | 'loop'
  | 'conflict'
  | 'not_ready'

export type KnowledgeReply =
  | { ok: true; data: unknown }
  | { ok: false; error: { code: KnowledgeErrorCode; message: string } }
