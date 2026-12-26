// local-entry-owner.mjs - the local confirm that records which CRM account owns this computer's Orca.
//
//   node local-entry-owner.mjs status  --profile <Orca user data folder>
//   node local-entry-owner.mjs confirm --profile <folder> --pick <number from status>
//   node local-entry-owner.mjs forget  --profile <folder>
//
// Run it on this computer, after the owner signed in once on http://localhost:<port>/orca. That sign-in is refused
// ("owner not confirmed") and listed here for an hour; the first to sign in is never taken as the owner by itself.
// It prints names and times only, never account ids or email addresses. No restart is needed.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [command] = process.argv.slice(2)
const option = (name) => {
  const at = process.argv.indexOf(name)
  return at > 0 ? process.argv[at + 1] : undefined
}
const profile = option('--profile')
if (!profile || !['status', 'confirm', 'forget'].includes(command)) {
  console.error(
    'usage: local-entry-owner.mjs status|confirm|forget --profile <folder> [--pick <number>]'
  )
  process.exit(2)
}
const dir = join(resolve(profile), 'local-entry')
const ownerFile = join(dir, 'owner.json')
const pendingFile = join(dir, 'pending.json')
const shownName = (name) => (name.includes('@') ? `${name.slice(0, 2)}… (name hidden)` : name)

function read(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
}
const pending = () =>
  (read(pendingFile)?.accounts ?? []).filter(
    (row) =>
      typeof row?.userId === 'string' &&
      typeof row.at === 'number' &&
      row.at > Date.now() - 3_600_000
  )

if (command === 'forget') {
  rmSync(ownerFile, { force: true })
  console.log('The owner record is removed. Sign-ins made by the old owner end within a minute.')
} else if (command === 'status') {
  const owner = read(ownerFile)
  console.log(owner?.userId ? `Owner: ${shownName(owner.displayName)}.` : 'No owner is recorded.')
  const list = pending()
  if (!list.length) {
    console.log('No sign-in from the last hour is waiting for a confirm.')
  }
  list.forEach((row, index) =>
    console.log(
      `${index + 1}. ${shownName(row.displayName)} - signed in ${new Date(row.at).toLocaleString()}`
    )
  )
} else {
  if (read(ownerFile)?.userId) {
    console.error('An owner is already recorded. Run forget first.')
    process.exit(1)
  }
  const pick = pending()[Number(option('--pick')) - 1]
  if (!pick) {
    console.error('Pick a number that status lists (sign-ins are kept for one hour).')
    process.exit(1)
  }
  mkdirSync(dir, { recursive: true })
  const temp = `${ownerFile}.tmp`
  writeFileSync(
    temp,
    JSON.stringify({
      version: 1,
      userId: pick.userId,
      organizationId: pick.organizationId,
      displayName: pick.displayName,
      confirmedAt: Date.now()
    }),
    { mode: 0o600 }
  )
  renameSync(temp, ownerFile)
  rmSync(pendingFile, { force: true })
  console.log(`Recorded ${shownName(pick.displayName)} as the owner. No restart is needed.`)
}
