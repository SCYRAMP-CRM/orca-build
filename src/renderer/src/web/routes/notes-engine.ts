import { crmAccountStorageScope } from './crm-account-storage'
import { createMemoryCopyDb, openIdbCopyDb } from './notes-copy-db'
import { NotesChecker, OPEN_FRESH_MS } from './notes-checker'
import type { CopyDb } from './notes-copy-types'
import { browserLock, createBrowserChannel, type NotesChannel, type NotesLock } from './notes-tabs'
import type { NotesClient } from './web-notes-client'

export type { NotesView, SaveState } from './notes-store'

export type NotesEngineDeps = {
  openDb?: () => Promise<CopyDb | null>
  now?: () => number
  /** Who this browser profile says is signed in, when it knows (empty when it does not). */
  hint?: () => string
  address?: () => string
  /** Quiet time after typing before the text is sent (two seconds). */
  sendDelayMs?: number
  /** Waits before trying again when the CRM did not answer. */
  retryDelaysMs?: readonly number[]
  persistDelayMs?: number
  /** How long a note counts as being typed in after a keystroke (three seconds). */
  typingMs?: number
  /** Lets only one tab send or check at a time (the browser's Web Locks by default). */
  lock?: NotesLock
  /** Tells other tabs the copy changed (a BroadcastChannel by default). */
  channel?: () => NotesChannel
}

function defaultHint(): string {
  try {
    return crmAccountStorageScope() ?? ''
  } catch {
    return ''
  }
}

/**
 * The notebook of this device: opens from the copy at once, checks the CRM quietly at most every five minutes,
 * keeps every change on the device first and sends it to the CRM afterwards. One engine per CRM client; the
 * Notes screen subscribes to it, and it goes on sending after the screen is closed.
 */
export class NotesEngine extends NotesChecker {
  private ready: Promise<void> | null = null
  private channel: NotesChannel | null = null
  private reloadTimer: ReturnType<typeof setTimeout> | null = null
  private readonly tabId = Math.random().toString(36).slice(2)
  private readonly hint: () => string
  private readonly address: () => string

  constructor(
    api: NotesClient,
    private readonly deps: NotesEngineDeps = {}
  ) {
    super(
      api,
      deps.now ?? Date.now,
      deps.persistDelayMs ?? 250,
      deps.sendDelayMs ?? 2000,
      deps.retryDelaysMs ?? [5000, 15_000, 30_000, 60_000, 120_000, 300_000],
      deps.lock ?? browserLock,
      deps.typingMs
    )
    this.hint = deps.hint ?? defaultHint
    this.address = deps.address ?? (() => globalThis.location?.origin ?? '')
  }

  protected override async writePointer(scope: string): Promise<void> {
    await this.db?.writePointer({ scope, hint: this.hint(), address: this.address() })
  }

  protected override async ensureReady(): Promise<void> {
    this.ready ??= this.init()
    await this.ready
  }

  private async init(): Promise<void> {
    this.db = (await (this.deps.openDb ?? (() => openIdbCopyDb()))()) ?? createMemoryCopyDb()
    this.listenToThePage()
    this.listenToTabs()
    try {
      const pointer = await this.db.readPointer()
      if (pointer && pointer.hint === this.hint() && pointer.address === this.address()) {
        const slice = await this.db.readAll(pointer.scope)
        if (slice.meta) {
          this.scope = pointer.scope
          this.pointerScope = pointer.scope
          this.slice = slice
          this.resetSaved(slice)
          this.emit()
        }
      }
    } catch {
      // A copy that cannot be read is the same as no copy: the CRM answers instead.
    }
  }

  /** Other tabs of this browser tell this one when they changed the copy; this one takes it in. */
  private listenToTabs(): void {
    this.channel = (this.deps.channel ?? createBrowserChannel)()
    this.channel.listen((message) => {
      if (message.from === this.tabId || this.disposed) {
        return
      }
      if (message.type === 'wiped') {
        this.forget()
      } else {
        if (this.reloadTimer) {
          clearTimeout(this.reloadTimer)
        }
        this.reloadTimer = setTimeout(() => void this.reloadFromDb(), 20)
      }
    })
  }

  protected override afterWrite(): void {
    this.channel?.post({ type: 'changed', from: this.tabId })
  }

  /** Another tab signed out or wiped the copy: nothing of it stays shown here. */
  private forget(): void {
    this.scope = null
    this.pointerScope = null
    this.slice = null
    this.resetSaved(null)
    this.failures.clear()
    this.stopReason = null
    this.hidden = 'signed-out'
    this.emit()
  }

  /** The page asks for the waiting changes to go out when it is hidden or closing, and when the network is back. */
  private listenToThePage(): void {
    if (typeof window === 'undefined') {
      return
    }
    const leave = (): void => {
      void this.persistNow()
      this.api.leaving?.(true)
      void this.flush().finally(() => this.api.leaving?.(false))
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('online', () => void this.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        leave()
      } else if ((this.slice?.outbox.length ?? 0) > 0) {
        void this.flush()
      }
    })
  }

  /** Called when the Notes screen opens: show the copy now, send what waits, check the CRM if the copy is stale. */
  async open(): Promise<void> {
    await this.ensureReady()
    if (this.view.kind === 'ready') {
      this.emit()
      if ((this.slice?.outbox.length ?? 0) > 0) {
        void this.flush()
      }
      // The newer text, if any, arrives a moment after the notes are shown.
      setTimeout(() => void this.check(false, true, { maxAgeMs: OPEN_FRESH_MS }), 0)
      return
    }
    await this.check(true)
  }

  /** Loads the copy once in the background (after sign-in, when the page is idle). */
  async prefetch(): Promise<void> {
    await this.ensureReady()
    if (this.view.kind === 'ready' ? this.isStale() : true) {
      await this.check(true, false)
    }
  }

  // ---- signing out ------------------------------------------------------------------------------

  /**
   * A deliberate sign-out. Sends what waits first; if changes are still waiting it does not sign out and says how
   * many, unless `force`.
   */
  async signOut(force = false): Promise<{ done: true } | { done: false; pending: number }> {
    if (!force) {
      await this.flush()
      const pending = this.slice?.outbox.length ?? 0
      if (pending > 0) {
        return { done: false, pending }
      }
    }
    await this.api.signOut()
    await this.wipe()
    return { done: true }
  }

  /** The CRM refused a sign-in typed here: the copy goes, unless it holds unsent changes (then it is only hidden). */
  async refused(): Promise<void> {
    if ((this.slice?.outbox.length ?? 0) > 0) {
      this.hidden = 'signed-out'
      this.emit()
      return
    }
    await this.wipe()
  }

  override dispose(): void {
    super.dispose()
    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer)
    }
    this.channel?.close()
    this.channel = null
  }

  /** Forgets this device's copy. */
  async wipe(): Promise<void> {
    for (const timer of [this.sendTimer, this.retryTimer, this.persistTimer]) {
      if (timer) {
        clearTimeout(timer)
      }
    }
    this.sendTimer = this.retryTimer = this.persistTimer = null
    await this.persistChain.catch(() => {})
    await this.db?.removeEverything().catch(() => {})
    this.scope = null
    this.pointerScope = null
    this.slice = null
    this.resetSaved(null)
    this.failures.clear()
    this.stopReason = null
    this.checkError = null
    this.hidden = 'signed-out'
    this.emit()
    this.channel?.post({ type: 'wiped', from: this.tabId })
  }
}

const engines = new WeakMap<NotesClient, NotesEngine>()

/** One engine per client, so closing and opening the screen keeps the same copy in memory. */
export function notesEngineFor(api: NotesClient): NotesEngine {
  let engine = engines.get(api)
  if (!engine) {
    engine = new NotesEngine(api)
    engines.set(api, engine)
  }
  return engine
}
