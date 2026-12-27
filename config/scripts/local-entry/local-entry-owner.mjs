// local-entry-owner.mjs - the local confirm that records which CRM account owns this computer's Orca.
//
//   node local-entry-owner.mjs status  --profile <Orca user data folder>
//   node local-entry-owner.mjs confirm --profile <folder> --pick <number from status>
//   node local-entry-owner.mjs forget  --profile <folder>
//   node local-entry-owner.mjs claim-allow --profile <folder> --from-profile <folder of a computer that has an owner>
//
// A repair tool. Normally no command is needed: on a computer with no owner, the first CRM sign-in made on that
// computer itself (http://localhost:<port>/orca) by an account of an organisation named in crm-entry.json
// ("claimOrganizations": ["<organisation id>"]) becomes the owner and opens Orca at once. With no such line, nobody
// can claim the computer.
//   claim-allow adds the organisation of another computer's recorded owner to this computer's crm-entry.json, so the
//           id is never typed or printed (it prints only how many organisations are now named).
//   status  tells who owns this computer, or that the record is damaged.
//   forget  removes the record (also a damaged one); the next local CRM sign-in becomes the owner.
//   confirm records an account that an older version listed as waiting (only entries of the last hour); it never
//           replaces an owner. Nothing is listed any more by this version, so it is rarely needed.
// It prints names and times only, never account ids or email addresses. No restart is needed.
import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join, resolve } from 'node:path'

const [command] = process.argv.slice(2)
const option = (name) => {
  const at = process.argv.indexOf(name)
  return at > 0 ? process.argv[at + 1] : undefined
}
const profile = option('--profile')
if (!profile || !['status', 'confirm', 'forget', 'claim-allow'].includes(command)) {
  console.error(
    'usage: local-entry-owner.mjs status|confirm|forget|claim-allow --profile <folder> [--pick <number>] [--from-profile <folder>]'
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
// 'none' (no file), 'owner' or 'damaged': a file that cannot be read is never "no owner".
function ownerState() {
  let text
  try {
    text = readFileSync(ownerFile, 'utf8')
  } catch (error) {
    return error?.code === 'ENOENT' ? { kind: 'none' } : { kind: 'damaged' }
  }
  try {
    const value = JSON.parse(text.replace(/^\uFEFF/, ''))
    return typeof value?.userId === 'string' &&
      typeof value.organizationId === 'string' &&
      typeof value.displayName === 'string' &&
      typeof value.confirmedAt === 'number'
      ? { kind: 'owner', owner: value }
      : { kind: 'damaged' }
  } catch {
    return { kind: 'damaged' }
  }
}
const settingsFile = join(resolve(profile), 'crm-entry.json')
const ID = /^\S{1,128}$/
// 'off' (no list), 'set' (n organisations) or 'damaged' (a bad entry or a list that is not one): nobody can claim then.
function claimSetting() {
  const settings = read(settingsFile)
  if (settings === null) {
    return { kind: 'off', count: 0, missing: !existsSync(settingsFile) }
  }
  const list = settings.claimOrganizations
  if (list === undefined || list === null) {
    return { kind: 'off', count: 0 }
  }
  if (
    !Array.isArray(list) ||
    list.length > 20 ||
    list.some((id) => typeof id !== 'string' || !ID.test(id))
  ) {
    return { kind: 'damaged', count: 0 }
  }
  return { kind: list.length ? 'set' : 'off', count: list.length }
}
function ownerOf(root) {
  const value = read(join(root, 'local-entry', 'owner.json'))
  return typeof value?.userId === 'string' &&
    typeof value.organizationId === 'string' &&
    ID.test(value.organizationId)
    ? value.organizationId
    : null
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
  console.log(
    'The owner record is removed. Sign-ins made by the old owner end within a minute. The next CRM sign-in made on this computer itself, by an account of a named organisation (status says whether one is named), becomes the owner.'
  )
} else if (command === 'status') {
  const state = ownerState()
  console.log(
    state.kind === 'owner'
      ? `Owner: ${shownName(state.owner.displayName)}.`
      : state.kind === 'damaged'
        ? 'The owner record is damaged: nobody can sign in. Run forget, then sign in on this computer.'
        : 'No owner is recorded. The next CRM sign-in made on this computer itself, by an account of a named organisation (status says whether one is named), becomes the owner.'
  )
  const claiming = claimSetting()
  console.log(
    claiming.kind === 'set'
      ? `Claiming: set up for ${claiming.count} organisation(s). The first local CRM sign-in of one of them becomes the owner.`
      : claiming.kind === 'damaged'
        ? 'Claiming: the claimOrganizations line in crm-entry.json is damaged, so nobody can claim this computer.'
        : 'Claiming: not set up (no claimOrganizations line in crm-entry.json), so nobody can claim this computer yet.'
  )
  const list = pending()
  list.forEach((row, index) =>
    console.log(
      `${index + 1}. ${shownName(row.displayName)} - listed by an older version ${new Date(row.at).toLocaleString()}`
    )
  )
} else if (command === 'claim-allow') {
  const from = option('--from-profile')
  const donor = from ? ownerOf(resolve(from)) : null
  if (!donor) {
    console.error(
      'Give --from-profile: the folder of a computer that has an owner (its local-entry\\owner.json is read).'
    )
    process.exit(1)
  }
  const settings = read(settingsFile)
  if (settings === null) {
    console.error('crm-entry.json is missing or cannot be read in this folder. Nothing changed.')
    process.exit(1)
  }
  const now = claimSetting()
  if (now.kind === 'damaged') {
    console.error(
      'The claimOrganizations line is damaged. Fix or remove it by hand first. Nothing changed.'
    )
    process.exit(1)
  }
  const list = Array.isArray(settings.claimOrganizations) ? settings.claimOrganizations : []
  if (!list.includes(donor)) {
    if (list.length >= 20) {
      console.error('Twenty organisations are named already. Nothing changed.')
      process.exit(1)
    }
    settings.claimOrganizations = [...list, donor]
    const temp = `${settingsFile}.${process.pid}.tmp`
    writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, { mode: 0o600 })
    renameSync(temp, settingsFile)
  }
  console.log(
    `crm-entry.json now names ${claimSetting().count} organisation(s) that may claim this computer.`
  )
} else {
  if (ownerState().kind !== 'none') {
    console.error('An owner record is there (or damaged). Run forget first.')
    process.exit(1)
  }
  const pick = pending()[Number(option('--pick')) - 1]
  if (!pick) {
    console.error(
      'Nothing is waiting. Sign in with the CRM on this computer itself: the first sign-in becomes the owner.'
    )
    process.exit(1)
  }
  mkdirSync(dir, { recursive: true })
  const temp = `${ownerFile}.${process.pid}.claim`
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
  try {
    // Create-only: an owner written by a sign-in in the meantime is never replaced.
    linkSync(temp, ownerFile)
  } catch (error) {
    rmSync(temp, { force: true })
    console.error(
      error?.code === 'EEXIST' ? 'An owner was recorded just now. Nothing changed.' : String(error)
    )
    process.exit(1)
  }
  rmSync(temp, { force: true })
  rmSync(pendingFile, { force: true })
  console.log(`Recorded ${shownName(pick.displayName)} as the owner. No restart is needed.`)
}
