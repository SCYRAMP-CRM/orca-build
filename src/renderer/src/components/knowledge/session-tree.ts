import type { Structure } from './knowledge-types'
import { SessionBase } from './session-base'
import { saveOpen } from './session-state'
import type { TreeNode } from './tree/tree-node'

const AHEAD = 100

/** Fetching the tree, branch by branch: only what is open, or about to be. */
export class SessionTree extends SessionBase {
  /** Rises with every fresh start of the tree; an answer to an older one is thrown away. */
  protected turn = 0

  current(): Structure | undefined {
    return this.state.structures.find((one) => one.id === this.state.structure)
  }

  /** What `tree.open` and the like need to know. */
  protected where(): { structure: string; marks?: boolean; at?: number } {
    const { structure, differences, at } = this.state
    return {
      structure,
      ...(differences && !at ? { marks: true } : {}),
      ...(at ? { at: at.change } : {})
    }
  }

  /** Fetches a tree from its start, with the branches in `open`; without a list, as many levels as can be read at once. */
  protected async load(open: readonly string[] | null): Promise<void> {
    const turn = ++this.turn
    const where = this.where()
    const [first, rest] = await Promise.all([
      this.call('tree.open', { ...where, node: null, depth: 4 }),
      open && open.length > 0
        ? this.call('tree.open', { ...where, nodes: open.slice(0, 200) })
        : Promise.resolve(null)
    ])
    if (turn !== this.turn || this.closed) {
      return
    }
    this.store.clear()
    this.store.blank = this.current()?.kind === 'blank'
    this.store.marks = this.state.differences
    this.view?.startOver()
    this.store.setAnswer([''], first.cards, first.more ?? {})
    if (rest) {
      this.store.setAnswer([], rest.cards, rest.more ?? {})
      for (const id of open ?? []) {
        const node = this.store.get(id)
        if (node?.kids) {
          this.store.setOpen(node, true)
        }
      }
    }
    if (!this.store.roots.some((node) => node.open)) {
      this.openFirstLevels()
    }
    this.set({
      status: 'ready',
      problem: null,
      empty: this.store.roots.length === 0,
      mayAdd: this.state.owner || this.store.roots.some((node) => node.card.right !== 'view'),
      rows: this.state.rows + 1
    })
    this.showChosen()
    await this.view?.relayout()
  }

  protected openFirstLevels(): void {
    const room = window.innerWidth < 700 ? 14 : 26
    let level = [...this.store.roots]
    let shown = level.length
    while (level.length > 0) {
      const below = level.flatMap((node) => node.kids ?? [])
      if (shown + below.length > room && shown > 1) {
        break
      }
      for (const node of level) {
        // Steps run to the right and take much room: they open when they are pressed.
        if (node.kids && node.kids.length > 0 && node.kids[0].card.rel !== 'step') {
          this.store.setOpen(node, true)
        }
      }
      shown += below.length
      level = level.filter((node) => node.open).flatMap((node) => node.kids ?? [])
    }
  }

  async toggle(node: TreeNode): Promise<void> {
    if (node.open) {
      this.store.setOpen(node, false)
    } else {
      if (node.kids === null) {
        await this.guard(() => this.fetch([node.key], 2))
      }
      if (!node.kids || this.store.get(node.key) !== node) {
        return
      }
      this.store.setOpen(node, true)
    }
    this.keepOpen()
    this.set({ rows: this.state.rows + 1 })
    await this.view?.relayout(node.key)
  }

  /** Opens a branch down to its end, in steps, so the page never waits for all of it. */
  async openAll(node: TreeNode): Promise<void> {
    let level = [node]
    while (level.length > 0 && !this.closed) {
      const unknown = level.filter((one) => one.kids === null).map((one) => one.key)
      for (let i = 0; i < unknown.length; i += 200) {
        await this.fetch(unknown.slice(i, i + 200), 1)
      }
      level.forEach((one) => this.store.setOpen(one, true))
      level = level
        .flatMap((one) => one.kids ?? [])
        .filter((one) => one.card.children > 0 && one.kind === 'node')
      this.set({ rows: this.state.rows + 1 })
      await this.view?.relayout(node.key)
    }
  }

  protected async fetch(ids: string[], depth: number): Promise<void> {
    const answer = await this.call('tree.open', { ...this.where(), nodes: ids, depth })
    this.store.setAnswer(ids, answer.cards, answer.more ?? {})
  }

  async more(node: TreeNode): Promise<void> {
    const parent = node.parent
    const after = parent ? parent.next : this.store.rootNext
    if (after === null) {
      return
    }
    await this.guard(async () => {
      const id = parent?.key ?? ''
      const answer = await this.call('tree.open', {
        ...this.where(),
        node: parent?.key ?? null,
        after
      })
      this.store.setChildren(id, answer.cards, answer.more?.[id] ?? null, true)
      this.set({ rows: this.state.rows + 1 })
      await this.view?.relayout(parent?.key ?? null)
    })
  }

  /** The children of the closed nodes on the screen are fetched before they are asked for: a branch opens at once. */
  async fetchAhead(): Promise<void> {
    const ids = (this.view?.onScreen() ?? [])
      .filter((node) => node.kind === 'node' && node.kids === null && node.card.children > 0)
      .slice(0, AHEAD)
      .map((node) => node.key)
    if (ids.length > 0) {
      const turn = this.turn
      const answer = await this.call('tree.open', { ...this.where(), nodes: ids })
      if (turn === this.turn) {
        this.store.setAnswer(ids, answer.cards, answer.more ?? {})
      }
    }
  }

  protected async bring(id: string): Promise<TreeNode | null> {
    if (!this.store.get(id)) {
      const answer = await this.call('tree.reveal', { ...this.where(), node: id })
      this.store.setAnswer(['', ...answer.path.slice(0, -1)], answer.cards, answer.more ?? {})
    }
    const node = this.store.get(id) ?? null
    for (let at = node?.parent ?? null; at; at = at.parent) {
      this.store.setOpen(at, true)
    }
    return node
  }

  /** Goes to a node, wherever it is: its path opens and it comes to the middle. */
  async jump(id: string, panel = true): Promise<void> {
    await this.guard(async () => {
      const node = await this.bring(id)
      if (!node) {
        return
      }
      if (node.card.children > 0 && node.kids === null) {
        await this.fetch([id], 1)
      }
      this.keepOpen()
      this.set({ rows: this.state.rows + 1, lit: new Set() })
      this.choose(id, panel)
      await this.view?.relayout()
      this.view?.show(id)
    })
  }

  protected keepOpen(): void {
    if (!this.state.at) {
      saveOpen(this.state.structure, this.openBranches())
    }
  }

  protected openBranches(): string[] {
    return [...this.store.nodes.values()].filter((node) => node.open).map((node) => node.key)
  }
}
