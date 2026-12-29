import { answerFromLookup, notSure } from './answer-from-lookup'
import type { Card, Version } from './knowledge-types'
import { problemOf, savedOpen } from './session-state'
import { SessionSync } from './session-sync'
import type { Drop } from './tree/tree-drag'
import type { TreeNode } from './tree/tree-node'

/** Everything the page does, without React: structures, versions, changes, questions. */
export class KnowledgeSession extends SessionSync {
  private undos: number[] = []

  async start(wanted: { structure: string | null; node: string | null }): Promise<void> {
    try {
      const [list, health] = await Promise.all([
        this.call('structure.list', {}),
        this.call('health', {})
      ])
      this.change = health.change
      const structure =
        list.structures.find((one) => one.id === wanted.structure)?.id ?? list.current
      this.set({
        structures: list.structures,
        structure,
        owner: list.me?.owner ?? true,
        person: list.me?.name ?? ''
      })
      await this.load(savedOpen(structure))
      if (wanted.node && !this.closed) {
        await this.jump(wanted.node).catch(() => undefined)
      }
      this.watch()
    } catch (error) {
      this.set({ status: 'problem', problem: problemOf(error) })
    }
  }

  retry(): void {
    this.set({ status: 'loading', problem: null })
    void this.start({ structure: this.state.structure, node: null })
  }

  async use(structure: string, differences: boolean): Promise<void> {
    const open = this.openBranches()
    this.set({
      structure,
      differences,
      at: null,
      since: null,
      lit: new Set(),
      placing: null,
      done: null,
      panel: this.state.panel?.kind === 'node' ? this.state.panel : null
    })
    await this.guard(async () => {
      if (structure !== 'main') {
        await this.call('structure.use', { structure })
      }
      await this.load(open)
      const { selected } = this.state
      if (selected && !this.store.get(selected)) {
        this.set({ selected: null, panel: null })
      }
      if (this.current()?.kind === 'blank' && this.state.empty) {
        this.set({ panel: { kind: 'unplaced' } })
      }
    })
  }

  async startBlank(name: string): Promise<void> {
    await this.guard(async () => {
      const made = await this.call('structure.create', { kind: 'blank', name })
      this.set({ structures: [...this.state.structures, made] })
      await this.use(made.id, false)
    })
  }

  async look(version: Version | null): Promise<void> {
    this.set({ at: version, since: null, placing: null, lit: new Set() })
    await this.guard(async () => {
      await this.load(savedOpen(this.state.structure))
      if (version) {
        const since = await this.call('version.compare', {
          structure: this.state.structure,
          from: version.change,
          to: this.change
        })
        if (this.state.at === version) {
          this.set({ since })
        }
      }
    })
  }

  async goBack(version: Version): Promise<void> {
    await this.guard(async () => {
      const { structure } = this.state
      const answer = await this.call('version.back', { structure, node: null, to: version.change })
      this.set({ at: null, since: null })
      this.remember(answer.change, this.texts.wentBack(answer.moved))
      await this.load(savedOpen(structure))
      await this.sync()
    })
  }

  async press(node: TreeNode): Promise<void> {
    const { placing, selected } = this.state
    if (placing) {
      this.set({ placing: null })
      if (placing.kind === 'move') {
        await this.move(placing.card, { parent: node.key, after: undefined })
      } else if (placing.kind === 'add') {
        this.openPanel({ kind: 'add', text: placing.text, parent: node.key, check: null })
        await this.check(placing.text, node.key)
      } else {
        await this.takeBranch(node.key)
      }
      return
    }
    const id = node.card.id
    if (node.kind === 'ghost') {
      await this.jump(id)
      return
    }
    const again = selected === id && this.state.panel?.kind === 'node'
    this.choose(id)
    if (node.card.children > 0 && (!node.open || again)) {
      await this.toggle(node)
    }
    this.view?.reach(node.key)
  }

  private remember(change: number, text: string): void {
    this.undos.push(change)
    this.set({ done: { text, change }, undoable: this.undos.length })
  }

  async move(card: Card, to: Drop): Promise<void> {
    if (to.parent === card.id) {
      return
    }
    await this.guard(async () => {
      const answer = await this.call('node.move', {
        structure: this.state.structure,
        id: card.id,
        parent: to.parent,
        ...(to.after === undefined ? {} : { after: to.after })
      })
      const target = to.parent ? this.store.get(to.parent) : undefined
      await this.sync()
      if (target && !target.open) {
        if (target.kids === null) {
          await this.fetch([target.key], 1)
        }
        this.store.setOpen(target, true)
        this.set({ rows: this.state.rows + 1 })
      }
      this.remember(answer.change, this.texts.moved(card.name, target?.card.name ?? ''))
      this.choose(card.id, false)
      await this.view?.relayout(to.parent)
      this.view?.reach(card.id)
    })
  }

  async undo(): Promise<void> {
    const change = this.undos.pop()
    if (change === undefined) {
      return
    }
    await this.guard(async () => {
      await this.call('undo', { change })
      this.set({ done: { text: this.texts.undone, change: null }, undoable: this.undos.length })
      await this.sync()
    })
  }

  /** Runs a change from a panel and brings the tree up to date. */
  async apply(run: () => Promise<{ change: number }>, text: string | null): Promise<boolean> {
    return await this.guard(async () => {
      const { change } = await run()
      if (text !== null) {
        this.remember(change, text)
      }
      await this.sync()
    })
  }

  async takeBranch(node: string): Promise<void> {
    await this.guard(async () => {
      const answer = await this.call('structure.takeBranch', {
        structure: this.state.structure,
        node,
        parent: null
      })
      this.say(this.texts.taken(answer.placed))
      await this.load(null)
      await this.sync()
    })
  }

  async check(text: string, parent: string | null): Promise<void> {
    await this.guard(async () => {
      const check = await this.call('check', {
        structure: this.state.structure,
        text,
        ...(parent ? { parent } : {})
      })
      const { panel } = this.state
      if (panel?.kind === 'add' && panel.text === text) {
        this.set({ panel: { ...panel, check } })
        const found = check.verdict === 'new' ? undefined : check.found[0]
        if (found) {
          await this.light([found.node.id])
        }
      }
    })
  }

  async addNode(name: string, parent: string | null, anyway: boolean): Promise<void> {
    await this.guard(async () => {
      const answer = await this.call('node.add', {
        structure: this.state.structure,
        name,
        parent,
        anyway
      })
      if (answer.result === 'check') {
        this.openPanel({ kind: 'add', text: name, parent, check: answer.check })
        return
      }
      const first = this.store.roots.length === 0
      this.remember(answer.change, this.texts.added(name))
      if (first) {
        await this.load(null)
      }
      await this.sync()
      await this.jump(answer.card.id)
    })
  }

  /** Lights up nodes in the tree, with the way to each of them open. */
  async light(ids: readonly string[]): Promise<void> {
    const lit = new Set<string>()
    for (const id of ids) {
      const node = await this.bring(id).catch(() => null)
      if (node) {
        lit.add(id)
      }
    }
    this.set({ lit, rows: this.state.rows + 1 })
    this.showChosen()
    await this.view?.relayout()
    const all = new Set(lit)
    for (const id of lit) {
      const above = this.store.get(id)?.parent
      if (above) {
        all.add(above.key)
      }
    }
    this.view?.showAll([...all])
  }

  async ask(q: string, about: string | null): Promise<void> {
    // What the last answer lit up is not the answer to this one.
    this.set({ lit: new Set() })
    this.openPanel({ kind: 'answer', q, about, answer: null })
    await this.guard(async () => {
      // The strict look-up decides whether the tree knows the answer, the same as in chats and calls. Only when it does
      // not, the older routing is asked, for what it does well: opening a page, choosing between nodes, figures.
      const found = await this.call('lookup', { q, ...(about ? { node: about } : {}) })
      const answer =
        found.verdict === 'sure'
          ? answerFromLookup(found)
          : notSure(
              await this.call('ask', {
                structure: this.state.structure,
                q,
                ...(about ? { node: about } : {})
              }),
              (id) => this.store.get(id)?.card
            )
      const { panel } = this.state
      if (panel?.kind !== 'answer' || panel.q !== q) {
        return
      }
      if (answer.kind === 'open' && answer.open) {
        await this.jump(answer.open.node)
        return
      }
      this.set({ panel: { ...panel, answer } })
      if (answer.light.length > 0) {
        await this.light(answer.light)
      }
    })
  }
}
