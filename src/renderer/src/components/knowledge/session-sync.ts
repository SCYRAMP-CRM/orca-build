import { installWindowVisibilityTimeoutPoller } from '@/lib/window-activity/window-visibility-timeout-poller'
import { SessionTree } from './session-tree'
import type { TreeNode } from './tree/tree-node'

const POLL_MS = 2000

/** Keeps the page up to date with the engine: someone else, or the night's work, may have changed the tree. */
export class SessionSync extends SessionTree {
  /** The number of the last change this page has seen. */
  protected change = 0
  private syncing: Promise<void> | null = null
  private stopWatching: (() => void) | null = null

  close(): void {
    this.closed = true
    this.stopWatching?.()
    this.stopWatching = null
  }

  protected watch(): void {
    this.stopWatching?.()
    this.stopWatching = installWindowVisibilityTimeoutPoller({
      run: async ({ trigger }) => {
        if (trigger !== 'install' && !this.closed && this.syncing === null) {
          await this.sync().catch(() => undefined)
        }
      },
      getDelayMs: () => POLL_MS
    })
  }

  /** Brings what is on the screen up to date with the engine: only the branches that changed are fetched again. */
  async sync(): Promise<void> {
    // One that is under way may have started before the change that is asked about.
    await this.syncing?.catch(() => undefined)
    const mine = this.syncNow().finally(() => {
      if (this.syncing === mine) {
        this.syncing = null
      }
    })
    this.syncing = mine
    await mine
  }

  protected async syncNow(): Promise<void> {
    const turn = this.turn
    const news = await this.call('changes.after', { change: this.change })
    if (news.change === this.change || this.closed) {
      return
    }
    this.change = news.change
    const { at } = this.state
    if (!at) {
      const parents = new Set<string>()
      for (const id of news.nodes) {
        // The numbers on the closed nodes above change too.
        for (let node: TreeNode | null = this.store.get(id) ?? null; node; node = node.parent) {
          if (node.kids !== null) {
            parents.add(node.key)
          }
        }
      }
      const ids = [...parents].slice(0, 200)
      // A long branch that was paged further keeps what was already fetched.
      const limit = Math.min(
        5000,
        Math.max(200, ...ids.map((id) => this.store.get(id)?.kids?.length ?? 0))
      )
      const [top, rest, list] = await Promise.all([
        this.call('tree.open', {
          ...this.where(),
          node: null,
          limit: Math.max(200, this.store.roots.length)
        }),
        ids.length > 0
          ? this.call('tree.open', { ...this.where(), nodes: ids, limit })
          : Promise.resolve(null),
        this.call('structure.list', {})
      ])
      if (turn !== this.turn) {
        return
      }
      this.store.setAnswer(['', ...ids], [...top.cards, ...(rest?.cards ?? [])], {
        ...top.more,
        ...rest?.more
      })
      await this.findLost(news.nodes, ids)
      this.set({
        structures: list.structures,
        empty: this.store.roots.length === 0,
        rows: this.state.rows + 1,
        data: this.state.data + 1
      })
      this.showChosen()
      await this.view?.relayout(this.state.selected)
    } else {
      this.set({ data: this.state.data + 1 })
    }
  }

  /** A changed node that left its old branch and whose new parent was not named: its path says where it is now. */
  protected async findLost(changed: readonly string[], fetched: readonly string[]): Promise<void> {
    const lost = changed.filter((id) => !this.store.get(id)).slice(0, 20)
    const { structure } = this.state
    const paths = await Promise.all(
      // One that may no longer be seen has no path: then it is right that it is gone.
      lost.map((node) => this.call('tree.path', { structure, node }).catch(() => null))
    )
    const homes = new Set<string>()
    for (const answer of paths) {
      const home = answer?.path.slice(0, -1).findLast((one) => this.store.get(one.id))
      if (home && this.store.get(home.id)?.kids && !fetched.includes(home.id)) {
        homes.add(home.id)
      }
    }
    if (homes.size > 0) {
      await this.fetch([...homes], 1)
    }
  }
}
