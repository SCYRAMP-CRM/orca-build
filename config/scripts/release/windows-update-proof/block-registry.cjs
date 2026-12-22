// Preloaded into the private build only (--block-registry): every download from the npm registry
// fails the way the certificate error did, without touching this PC's certificates or network.
const realFetch = globalThis.fetch

globalThis.fetch = (input, init) => {
  const url = String(input?.url ?? input)
  if (url.startsWith('https://registry.npmjs.org/')) {
    const cause = new Error('unable to verify the first certificate (simulated)')
    cause.code = 'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
    return Promise.reject(new TypeError('fetch failed', { cause }))
  }
  return realFetch(input, init)
}
