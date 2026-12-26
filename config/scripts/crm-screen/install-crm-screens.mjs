// install-crm-screens.mjs - put a CRM screens package on this computer and name it for Orca Build. One time per package.
//
//   node install-crm-screens.mjs --profile <Orca Build data folder> --package <folder of one built package (has server.js)>
//   node install-crm-screens.mjs --profile <dir> --off          (turns the screens off: renames crm-screens.json away)
//   node install-crm-screens.mjs --profile <dir> --status
//
// The package is copied to <profile>/crm-screens/packages/<its folder name> (the folder name is its 24-character id), and the
// settings file <profile>/crm-screens.json is written last, so nothing is served before the files are in place. Nothing is
// restarted: the server reads the file again every few seconds. The package is never part of a release.
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const SWITCH = 'crm-screens.json'

export function installCrmScreens({ profile, packageDir }) {
  const source = resolve(packageDir)
  const id = basename(source)
  if (!/^[0-9a-f]{24}$/.test(id)) {
    throw new Error('The package folder must be named by its 24-character id')
  }
  if (!existsSync(join(source, 'server.js'))) {
    throw new Error('That folder holds no CRM screens package (no server.js)')
  }
  if (!existsSync(profile) || !statSync(profile).isDirectory()) {
    throw new Error('No such profile folder')
  }
  const runtimeDir = join(resolve(profile), 'crm-screens', 'packages')
  mkdirSync(runtimeDir, { recursive: true })
  const installed = join(runtimeDir, id)
  if (!existsSync(join(installed, 'server.js'))) {
    // Copied aside and renamed, so a stopped copy is never taken for a package.
    const staging = `${installed}.copying-${process.pid}`
    cpSync(source, staging, { recursive: true, dereference: true })
    renameSync(staging, installed)
  }
  writeFileSync(join(profile, SWITCH), `${JSON.stringify({ runtimeDir, packageId: id }, null, 2)}\n`)
  return { runtimeDir, packageId: id }
}

export function turnOff(profile) {
  const file = join(profile, SWITCH)
  if (!existsSync(file)) {
    return false
  }
  renameSync(file, `${file}.off`)
  return true
}

export function status(profile) {
  const file = join(profile, SWITCH)
  if (!existsSync(file)) {
    return { on: false }
  }
  const { runtimeDir, packageId } = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  return { on: true, packageId, installed: existsSync(join(runtimeDir, packageId, 'server.js')) }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { values } = parseArgs({
    options: {
      profile: { type: 'string' },
      package: { type: 'string' },
      off: { type: 'boolean' },
      status: { type: 'boolean' }
    }
  })
  if (!values.profile || !(values.package || values.off || values.status)) {
    console.error('usage: --profile <dir> (--package <package folder> | --off | --status)')
    process.exit(2)
  }
  if (values.status) {
    console.log(JSON.stringify(status(values.profile)))
  } else if (values.off) {
    console.log(turnOff(values.profile) ? 'CRM screens switched off' : 'CRM screens were not switched on')
  } else {
    const done = installCrmScreens({ profile: values.profile, packageDir: values.package })
    console.log(`CRM screens package ${done.packageId} installed and switched on`)
  }
}
