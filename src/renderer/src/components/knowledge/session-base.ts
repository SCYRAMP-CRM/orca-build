import { KnowledgeError, type KnowledgeCall } from './knowledge-types'
import {
  BEFORE_START,
  problemOf,
  type Panel,
  type Placing,
  type SessionState,
  type SessionTexts
} from './session-state'
import type { TreeStore } from './tree/tree-store'
import type { TreeView } from './tree/tree-view'

/** What the page knows and shows, and who is told when it changes. */
export class SessionBase {
  readonly store: TreeStore
  view: TreeView | null = null
  protected readonly call: KnowledgeCall
  protected readonly texts: SessionTexts
  protected state: SessionState = BEFORE_START
  protected closed = false
  private readonly listeners = new Set<() => void>()

  constructor(call: KnowledgeCall, store: TreeStore, texts: SessionTexts) {
    this.call = call
    this.store = store
    this.texts = texts
  }

  readonly snapshot = (): SessionState => this.state
  request: KnowledgeCall = (method, params) => this.call(method, params)

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  protected set(next: Partial<SessionState>): void {
    this.state = { ...this.state, ...next }
    this.listeners.forEach((listener) => listener())
  }

  attach(view: TreeView | null): void {
    this.view = view
    this.showChosen()
  }

  openPanel(panel: Panel | null): void {
    this.set({ panel, ...(panel === null ? { lit: new Set<string>() } : {}) })
    this.showChosen()
  }

  protected showChosen(): void {
    const { selected, lit } = this.state
    const path = new Set<string>()
    for (const id of lit.size > 0 ? lit : selected ? [selected] : []) {
      for (let at = this.store.get(id)?.parent ?? null; at; at = at.parent) {
        path.add(at.key)
      }
      if (lit.size === 0) {
        path.add(id)
      }
    }
    this.view?.setChosen(lit.size > 0 ? null : selected, path, lit)
  }

  choose(id: string | null, panel = true): void {
    this.set({
      selected: id,
      lit: new Set(),
      panel: id && panel ? { kind: 'node', id } : panel ? null : this.followed(id)
    })
    this.showChosen()
  }

  /** Moving with the arrow keys changes the open node panel, but does not open one. */
  protected followed(id: string | null): Panel | null {
    const { panel } = this.state
    return id && panel?.kind === 'node' ? { kind: 'node', id } : panel
  }

  place(placing: Placing | null): void {
    this.set({ placing })
  }

  say(text: string, bad = false): void {
    this.set({ done: { text, change: null, bad } })
  }

  clearDone(): void {
    this.set({ done: null })
  }

  /** A refusal of the engine becomes one plain sentence at the bottom of the page. */
  async guarded(run: () => Promise<void>): Promise<boolean> {
    return this.guard(run)
  }

  protected async guard(run: () => Promise<void>): Promise<boolean> {
    try {
      await run()
      return true
    } catch (error) {
      const problem = problemOf(error)
      if (problem === 'loop') {
        this.say(this.texts.loop, true)
      } else {
        const said = error instanceof KnowledgeError ? error.message : ''
        this.say(said || this.texts.failed, true)
      }
      return false
    }
  }
}
