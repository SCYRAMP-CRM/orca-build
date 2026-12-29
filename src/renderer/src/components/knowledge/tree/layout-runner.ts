import { LayoutState, type LayoutAnswer, type LayoutPatch } from './layout-state'

/**
 * Sends patches to the layout worker, one at a time; what is asked for meanwhile goes together in the next one. `done`
 * gets the number of the last request that is in the answer.
 */
export class LayoutRunner {
  private worker: Worker | null = null
  private readonly own = new LayoutState()
  private busy = false
  private again = false
  private closed = false
  private readonly take: () => LayoutPatch
  private readonly done: (answer: LayoutAnswer, upTo: number) => void
  private asked = 0
  private taken = 0
  private waiting: { mine: number; resolve: () => void }[] = []

  constructor(take: () => LayoutPatch, done: (answer: LayoutAnswer, upTo: number) => void) {
    this.take = take
    this.done = done
    if (typeof Worker !== 'undefined') {
      this.worker = new Worker(new URL('./tree-layout.worker.ts', import.meta.url), {
        type: 'module'
      })
      this.worker.onmessage = (event: MessageEvent<LayoutAnswer>) => this.receive(event.data)
      this.worker.onerror = (event) => {
        // The page must never stay empty because a worker could not start; report it and draw nothing half done.
        console.error('[knowledge] the layout worker failed', event.message)
      }
    }
  }

  /** The number the next request gets. */
  get next(): number {
    return this.asked + 1
  }

  /** Asks for new places; resolves when they are shown. */
  ask(): Promise<void> {
    this.asked++
    const mine = this.asked
    return new Promise((resolve) => {
      this.waiting.push({ mine, resolve })
      this.run()
    })
  }

  private run(): void {
    if (this.closed) {
      return
    }
    if (this.busy) {
      this.again = true
      return
    }
    const patch = this.take()
    this.taken = this.asked
    if (this.worker === null) {
      this.finish(this.own.apply(patch))
      return
    }
    this.busy = true
    this.worker.postMessage(patch)
  }

  private receive(answer: LayoutAnswer): void {
    if (this.closed) {
      return
    }
    this.busy = false
    this.finish(answer)
    if (this.again) {
      this.again = false
      this.run()
    }
  }

  private finish(answer: LayoutAnswer): void {
    const upTo = this.taken
    this.done(answer, upTo)
    const ready = this.waiting.filter((one) => one.mine <= upTo)
    this.waiting = this.waiting.filter((one) => one.mine > upTo)
    ready.forEach((one) => one.resolve())
  }

  close(): void {
    this.closed = true
    this.worker?.terminate()
  }
}
