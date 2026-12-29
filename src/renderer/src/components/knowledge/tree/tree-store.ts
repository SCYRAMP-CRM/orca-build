import type { Card } from '../knowledge-types'
import type { LayoutPatch } from './layout-state'
import { STEP } from './tree-layout'
import { keyOf, moreCard, nameOf, type TreeNode, type Words } from './tree-node'
import { fitText, NAME_MAX, PAD, textWidth, WORD_GAP } from './tree-text'

const ROOT = ''
const byOrder = (a: Card, b: Card): number => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0)
/**
 * The part of the tree this page has fetched, and which branches are open. It keeps what changed since the last
 * layout, so opening one branch among 100,000 nodes sends that branch only.
 */
export class TreeStore {
  readonly nodes = new Map<string, TreeNode>()
  readonly byHandle: (TreeNode | undefined)[] = []
  roots: TreeNode[] = []
  /** The structure shown is one from blank. */
  blank = false
  /** Differences are shown: only then do boxes carry a colour and its word. */
  marks = false
  rootNext: string | null = null
  private free: number[] = []
  /** Handles given up lately: the drawing on screen may still use them, so they wait for two layouts. */
  private freeing: [number[], number[]] = [[], []]
  private touched = new Set<TreeNode>()
  private relinked = new Set<number>()
  private rootsChanged = true
  private patchId = 0
  private readonly words: Words

  constructor(words: Words) {
    this.words = words
  }

  get(id: string): TreeNode | undefined {
    return this.nodes.get(id)
  }

  private make(key: string, kind: TreeNode['kind'], card: Card): TreeNode {
    const node: TreeNode = {
      handle: this.free.pop() ?? this.byHandle.length,
      key,
      kind,
      card,
      parent: null,
      kids: null,
      next: null,
      open: false,
      name: '',
      nameWidth: 0,
      word: '',
      badge: '',
      width: 0
    }
    this.byHandle[node.handle] = node
    this.nodes.set(key, node)
    return node
  }

  /** Forgets a node and everything fetched below it, unless a node has meanwhile been put somewhere else. */
  private drop(node: TreeNode): void {
    const stack = [node]
    while (stack.length > 0) {
      const gone = stack.pop()!
      this.nodes.delete(gone.key)
      this.byHandle[gone.handle] = undefined
      this.freeing[1].push(gone.handle)
      this.relinked.add(gone.handle)
      this.touched.delete(gone)
      for (const child of gone.kids ?? []) {
        if (child.parent === gone) {
          stack.push(child)
        }
      }
    }
  }

  /** Works out what stands in the box. */
  private describe(node: TreeNode): void {
    const { card } = node
    const fitted = fitText(nameOf(card) || '…', NAME_MAX)
    node.name = fitted.text
    node.nameWidth = fitted.width
    node.word =
      node.kind === 'ghost'
        ? this.words.ghost
        : card.mark !== null
          ? this.blank && card.main
            ? this.words.inMain(card.main.name)
            : this.words[card.mark]
          : (card.missing[0] ?? '')
    node.badge =
      node.kind === 'node' && card.children > 0 && !node.open
        ? `+${card.below.toLocaleString('en')}`
        : ''
    node.width =
      fitted.width +
      PAD * 2 +
      (node.word ? WORD_GAP + textWidth(node.word) : 0) +
      (node.badge ? 9 + textWidth(node.badge) : 0)
    this.touched.add(node)
  }

  describeAll(): void {
    for (const node of this.nodes.values()) {
      this.describe(node)
    }
  }

  /**
   * Puts the children of `parentId` in place ('' = the start of the tree). `append` for a following page.
   * A node that stood elsewhere is taken from there, with its open branches.
   */
  setChildren(parentId: string, cards: readonly Card[], next: string | null, append = false): void {
    const parent = parentId === ROOT ? null : (this.nodes.get(parentId) ?? null)
    if (parentId !== ROOT && parent === null) {
      return
    }
    const before = parent ? (parent.kids ?? []) : this.roots
    const kept = append ? before.filter((node) => node.kind !== 'more') : []
    const list = [...kept]
    const present = new Set(kept)
    for (const given of cards.toSorted(byOrder)) {
      const card = this.marks || given.mark === null ? given : { ...given, mark: null, main: null }
      const key = keyOf(card)
      let node = this.nodes.get(key)
      if (node && present.has(node)) {
        node.card = card
        this.describe(node)
        continue
      }
      if (node && this.isAbove(node, parent)) {
        // Two answers that crossed on the way: the newer one puts the branch right on the next refresh.
        continue
      }
      node ??= this.make(key, card.ghost ? 'ghost' : 'node', card)
      if (node.parent !== parent) {
        this.unlink(node)
        node.parent = parent
      }
      node.card = card
      if (card.children === 0) {
        for (const child of node.kids ?? []) {
          if (child.parent === node) {
            this.drop(child)
          }
        }
        node.kids = []
        node.open = false
        this.relinked.add(node.handle)
      }
      this.describe(node)
      present.add(node)
      list.push(node)
    }
    if (next !== null) {
      const total = parent ? parent.card.children : 0
      const key = `+${parentId}`
      const more = this.nodes.get(key) ?? this.make(key, 'more', moreCard(parentId))
      more.parent = parent
      more.card = {
        ...moreCard(parentId),
        name: this.words.more(Math.max(0, total - list.filter((n) => n.kind === 'node').length))
      }
      this.describe(more)
      present.add(more)
      list.push(more)
    }
    for (const node of before) {
      if (!present.has(node) && node.parent === parent && this.nodes.get(node.key) === node) {
        this.drop(node)
      }
    }
    if (parent) {
      parent.kids = list
      parent.next = next
      this.relinked.add(parent.handle)
      this.describe(parent)
    } else {
      this.roots = list
      this.rootNext = next
      this.rootsChanged = true
    }
  }

  private isAbove(node: TreeNode, below: TreeNode | null): boolean {
    for (let at = below; at; at = at.parent) {
      if (at === node) {
        return true
      }
    }
    return false
  }

  private unlink(node: TreeNode): void {
    const { parent } = node
    if (parent?.kids?.includes(node)) {
      parent.kids = parent.kids.filter((child) => child !== node)
      this.relinked.add(parent.handle)
    } else if (!parent && this.roots.includes(node)) {
      this.roots = this.roots.filter((child) => child !== node)
      this.rootsChanged = true
    }
  }

  /** Takes a flat answer of the engine. `asked` are the parents that were asked for, so an empty one becomes empty. */
  setAnswer(
    asked: readonly string[],
    cards: readonly Card[],
    more: Readonly<Record<string, string>>
  ): void {
    const byParent = new Map<string, Card[]>()
    for (const id of asked) {
      byParent.set(id, [])
    }
    for (const card of cards) {
      const id = card.parent ?? ROOT
      const list = byParent.get(id)
      if (list) {
        list.push(card)
      } else {
        byParent.set(id, [card])
      }
    }
    // A parent must be in the store before its children: go from the parents that are there to the ones they bring.
    const waiting = new Map(byParent)
    let moved = true
    while (waiting.size > 0 && moved) {
      moved = false
      for (const [id, list] of waiting) {
        if (id === ROOT || this.nodes.has(id)) {
          this.setChildren(id, list, more[id] ?? null)
          waiting.delete(id)
          moved = true
        }
      }
    }
  }

  setOpen(node: TreeNode, open: boolean): void {
    if (node.open === open || node.card.children === 0) {
      return
    }
    node.open = open
    this.relinked.add(node.handle)
    this.describe(node)
  }

  clear(): void {
    this.roots.forEach((node) => this.drop(node))
    this.roots = []
    this.rootNext = null
    this.rootsChanged = true
  }

  /** The nodes in the order of the list, open branches only. */
  shown(): { node: TreeNode; level: number; at: number; of: number }[] {
    const rows: { node: TreeNode; level: number; at: number; of: number }[] = []
    const walk: { list: TreeNode[]; i: number; level: number }[] = [
      { list: this.roots, i: 0, level: 1 }
    ]
    while (walk.length > 0) {
      const top = walk.at(-1)!
      if (top.i >= top.list.length) {
        walk.pop()
        continue
      }
      const node = top.list[top.i++]
      rows.push({ node, level: top.level, at: top.i, of: top.list.length })
      if (node.open && node.kids && node.kids.length > 0) {
        walk.push({ list: node.kids, i: 0, level: top.level + 1 })
      }
    }
    return rows
  }

  takePatch(): LayoutPatch {
    const touched = [...this.touched]
    const handles = new Int32Array(touched.length)
    const widths = new Float32Array(touched.length)
    const flags = new Uint8Array(touched.length)
    touched.forEach((node, i) => {
      handles[i] = node.handle
      widths[i] = node.width
      flags[i] = node.card.rel === 'step' && node.kind !== 'more' ? STEP : 0
    })
    const kids: number[] = []
    for (const handle of this.relinked) {
      const node = this.byHandle[handle]
      const list = node?.open ? (node.kids ?? []) : []
      kids.push(handle, list.length)
      for (const child of list) {
        kids.push(child.handle)
      }
    }
    const patch: LayoutPatch = {
      id: ++this.patchId,
      size: this.byHandle.length,
      roots: this.rootsChanged ? Int32Array.from(this.roots, (node) => node.handle) : null,
      handles,
      widths,
      flags,
      kids: Int32Array.from(kids)
    }
    this.free.push(...this.freeing[0])
    this.freeing = [this.freeing[1], []]
    this.touched = new Set()
    this.relinked = new Set()
    this.rootsChanged = false
    return patch
  }
}
