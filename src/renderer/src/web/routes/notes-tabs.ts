// What two tabs or windows of the same browser share: a lock so only one sends or checks at a time, and a
// channel to tell each other the copy changed.

export type NotesLock = <T>(name: string, run: () => Promise<T>) => Promise<T>

const chains = new Map<string, Promise<unknown>>()

/** The browser's Web Locks when it has them (all tabs); otherwise one at a time inside this page only. */
export const browserLock: NotesLock = (name, run) => {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (locks?.request) {
    return locks.request(name, run) as Promise<Awaited<ReturnType<typeof run>>>
  }
  const previous = chains.get(name) ?? Promise.resolve()
  const next = previous.then(run, run)
  chains.set(
    name,
    next.catch(() => {})
  )
  return next
}

export type NotesChannel = {
  post(message: NotesTabMessage): void
  listen(handler: (message: NotesTabMessage) => void): () => void
  close(): void
}

export type NotesTabMessage = { type: 'changed' | 'wiped'; from: string }

const NAME = 'orca-notes-copy'

/** A BroadcastChannel, or nothing when the browser has none (one tab then works as before). */
export function createBrowserChannel(): NotesChannel {
  if (typeof BroadcastChannel === 'undefined') {
    return { post() {}, listen: () => () => {}, close() {} }
  }
  const channel = new BroadcastChannel(NAME)
  return {
    post: (message) => channel.postMessage(message),
    listen(handler) {
      const on = (event: MessageEvent): void => handler(event.data as NotesTabMessage)
      channel.addEventListener('message', on)
      return () => channel.removeEventListener('message', on)
    },
    close: () => channel.close()
  }
}
