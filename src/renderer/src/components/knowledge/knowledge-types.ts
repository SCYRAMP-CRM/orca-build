/** The shapes of contract.md, section 3. To be replaced by src/shared/knowledge once the engine branch has them. */
export type Right = 'view' | 'add' | 'edit'
export type Mark = 'moved' | 'yours' | 'new'
export type Ref = { id: string; name: string }
export type Card = {
  id: string
  name: string
  kind: string
  parent: string | null
  rel: 'part' | 'step'
  step: number | null
  order: string
  children: number
  below: number
  mark: Mark | null
  main: Ref | null
  ghost: boolean
  changedAt: string
  missing: string[]
  shared: boolean
  right?: Right
}
export type FactSource = {
  kind: 'typed' | 'voice' | 'chat' | 'crm' | 'file' | 'item' | 'ai'
  ref: string | null
  title: string | null
  at: string
}
export type Fact = {
  id: string
  node: string
  text: string
  slot: string | null
  value: string | null
  by: string
  source: FactSource
  from: string
  until: string | null
  sure: number
  old: boolean
}
export type Section = 'documents' | 'tasks' | 'reports' | 'files' | 'crm' | 'steps' | 'history'
export type ItemRef = {
  kind: 'file' | 'link' | 'b2' | 'crm' | 'orca_item' | 'chat' | 'node'
  id: string
  type?: string
  url?: string
}
export type Item = {
  id: string
  node: string
  section: Section
  title: string
  sub: string | null
  at: string | null
  ref: ItemRef
  state: 'linked' | 'suggested'
  sure: number
}
export type Structure = {
  id: string
  name: string
  kind: 'main' | 'changes' | 'blank'
  owner: string
  placed: number
  notPlaced: number
}
export type Check = {
  verdict: 'same' | 'unsure' | 'contradiction' | 'detail' | 'new'
  sure: number
  by: 'rule' | 'model'
  found: { node: Ref; fact: string | null; text: string; path: string[]; why: string }[]
  place: { parent: Ref; why: string } | null
}
export type Figures = {
  title: string
  rows: { label: string; value: number; unit: string | null; count: number }[]
  records: Item[]
  asOf: string
  changedSince: number | null
}
export type Answer = {
  kind: 'answer' | 'choose' | 'open' | 'figures' | 'not_in_tree'
  text: string
  used: { node: string; fact: string | null; text: string; source: FactSource | null }[]
  light: string[]
  choices: Card[]
  open: { node: string; section: Section | null } | null
  figures: Figures | null
  nearest: Card[]
  asOf: string | null
}
/** The strict look-up the voice and the chats use: only 'sure' carries an answer. */
export type Lookup = {
  verdict: 'sure' | 'near' | 'none'
  text: string
  say: string
  used: Answer['used']
  about: Ref | null
  asOf: string | null
  figures: Figures | null
}
export type NodePage = {
  card: Card
  path: Ref[]
  note: string
  facts: Fact[]
  /** No longer true; the last one first. */
  ended?: Fact[]
  links: { id: string; name: string; kind: string; label: string | null }[]
  sections: { section: Section; count: number; first: Item[] }[]
  also: { structure: string; path: Ref[] }[]
}
export type Hit = {
  card: Card
  path: Ref[]
  why: 'name' | 'words' | 'spelling' | 'meaning'
  snippet: string | null
  in: 'node' | 'fact' | 'file' | 'record'
}
export type Version = {
  id: string
  at: string
  by: string
  title: string
  why: string | null
  moved: number
  change: number
}
export type Compared = {
  moved: { id: string; name: string; was: Ref | null; now: Ref | null }[]
  added: Ref[]
  retired: Ref[]
}
export type Question = {
  id: string
  text: string
  /** The ways it was asked. */
  wordings: string[]
  state: 'open' | 'answered'
  times: number
  firstAt: string
  lastAt: string
  askedIn: 'call' | 'chat' | 'typed'
  node: Ref | null
  answer: string | null
  fact: Fact | null
}
/** What saving an answer would do. `quiet`: it is kept and shown, but never read aloud. */
export type AnswerCheck = {
  q: string
  text: string
  place: Ref | null
  quiet: boolean
  check: Check
}
type AnswerInput = { id?: string; q?: string; text: string; node?: string }
export type Cards = { cards: Card[]; more: Record<string, string>; change: number }
type InStructure<T> = T & { structure: string }
type Changed = { change: number }

/** Every call the screen makes: what it sends and what it gets back (contract.md, section 4). */
export type KnowledgeCalls = {
  health: [
    Record<string, never>,
    { ready: boolean; nodes: number; meaning: string; change: number }
  ]
  'structure.list': [
    Record<string, never>,
    { structures: Structure[]; current: string; me?: { name: string; owner: boolean } }
  ]
  'structure.create': [{ kind: 'changes' | 'blank'; name?: string }, Structure]
  'structure.use': [{ structure: string }, { current: string }]
  'structure.takeBranch': [InStructure<{ node: string; parent: string | null }>, { placed: number }]
  'tree.open': [
    InStructure<{
      node?: string | null
      nodes?: string[]
      depth?: number
      marks?: boolean
      at?: number
      limit?: number
      after?: string
    }>,
    { cards: Card[]; next?: string | null; more?: Record<string, string>; change: number }
  ]
  'tree.path': [InStructure<{ node: string }>, { path: Ref[] }]
  'tree.reveal': [
    InStructure<{ node: string; marks?: boolean; at?: number }>,
    { cards: Card[]; path: string[]; more?: Record<string, string> }
  ]
  'tree.unplaced': [
    InStructure<{ q?: string; limit?: number; after?: string }>,
    { cards: Card[]; total: number; next: string | null }
  ]
  'node.get': [InStructure<{ id: string }>, NodePage]
  'node.section': [
    { id: string; section: Section; below?: true; after?: string; limit?: number },
    { items: Item[]; total: number; next: string | null; asOf: string | null }
  ]
  check: [InStructure<{ text: string; parent?: string }>, Check]
  'node.add': [
    InStructure<{
      name: string
      parent: string | null
      after?: string | null
      rel?: 'part' | 'step'
      note?: string
      facts?: string[]
      anyway?: boolean
    }>,
    { result: 'added'; card: Card; change: number } | { result: 'check'; check: Check }
  ]
  'node.edit': [{ id: string; name?: string; note?: string }, { card: Card; change: number }]
  'node.move': [
    InStructure<{
      id: string
      parent: string | null
      after?: string | null
      rel?: 'part' | 'step'
    }>,
    { cards: Card[]; change: number }
  ]
  'node.fine': [InStructure<{ id?: string; all?: boolean }>, { left: number }]
  'node.unplace': [InStructure<{ id: string }>, Changed]
  'fact.add': [
    { node: string; text: string; anyway?: boolean },
    { result: 'added'; fact: Fact; change: number } | { result: 'check'; check: Check }
  ]
  'fact.end': [{ id: string }, { fact: Fact; change: number }]
  'fact.replace': [{ id: string; text: string }, { fact: Fact; change: number }]
  'file.put': [
    { node: string; name: string; type: string; base64: string },
    { item: Item; change: number }
  ]
  'file.read': [{ id: string }, { name: string; type: string; size: number; base64: string }]
  'attach.decide': [{ id: string; accept: boolean }, Changed]
  search: [
    InStructure<{ q: string; typing: boolean; limit?: number }>,
    { hits: Hit[]; took: number }
  ]
  ask: [InStructure<{ q: string; node?: string }>, Answer]
  lookup: [{ q: string; node?: string }, Lookup]
  'version.list': [InStructure<{ node?: string }>, { versions: Version[] }]
  'version.save': [InStructure<{ node?: string; title: string }>, { id: string; change: number }]
  'version.compare': [InStructure<{ node?: string; from: number; to: number }>, Compared]
  'version.back': [
    InStructure<{ node: string | null; to: number }>,
    { moved: number; stayed: Ref[]; change: number }
  ]
  'question.note': [
    { q: string; from: 'call' | 'chat' | 'typed' },
    { question: Question; known: boolean }
  ]
  'question.list': [
    { state: 'open' | 'answered'; q?: string; limit?: number; after?: string },
    { questions: Question[]; next: string | null; open: number; answered: number }
  ]
  'question.check': [AnswerInput, AnswerCheck]
  'question.answer': [
    AnswerInput & { anyway?: boolean; replace?: string },
    (
      | { result: 'added'; fact: Fact; node: Ref; question: Question | null; change: number }
      | { result: 'check'; check: Check }
    )
  ]
  'question.drop': [{ id: string }, Changed]
  undo: [{ change: number }, Changed]
  'changes.after': [{ change: number }, { change: number; nodes: string[]; structures: string[] }]
}
export type KnowledgeMethod = keyof KnowledgeCalls
export type KnowledgeCall = <M extends KnowledgeMethod>(
  method: M,
  params: KnowledgeCalls[M][0]
) => Promise<KnowledgeCalls[M][1]>

export type KnowledgeProblem =
  | 'bad_request'
  | 'not_found'
  | 'forbidden'
  | 'loop'
  | 'conflict'
  | 'not_ready'
  | 'unreachable'

export class KnowledgeError extends Error {
  readonly code: KnowledgeProblem
  constructor(code: KnowledgeProblem, message: string) {
    super(message)
    this.code = code
  }
}
