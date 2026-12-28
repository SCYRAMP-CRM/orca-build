/** A stand-in browser storage for tests: it can be made full (writes fail) or blocked (reads and writes fail). */
export function createMemoryStorage() {
  const data = new Map<string, string>()
  const state = { full: false, blocked: false }
  const storage = {
    getItem: (key: string): string | null => {
      if (state.blocked) {
        throw new Error('blocked')
      }
      return data.get(key) ?? null
    },
    setItem: (key: string, value: string): void => {
      if (state.blocked || state.full) {
        throw new Error('QuotaExceededError')
      }
      data.set(key, value)
    },
    removeItem: (key: string): void => {
      data.delete(key)
    }
  }
  return { storage, state, data }
}
