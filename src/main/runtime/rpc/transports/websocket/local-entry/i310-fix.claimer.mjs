// usage: node --experimental-transform-types claimer.mjs <storeTsFileUrl> <profile> <userId> <orgId> <startAtMs>
const [, , store, profile, userId, orgId, startAt] = process.argv
const { OwnerStore } = await import(store)
const s = new OwnerStore(profile)
while (Date.now() < Number(startAt)) {
  /* spin to the same instant */
}
let out
try {
  out = await s.claim({ userId, organizationId: orgId, displayName: `n-${userId}` })
} catch (e) {
  out = `error:${e.code ?? e.message}`
}
console.log(out)
