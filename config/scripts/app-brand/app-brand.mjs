// Why: the scripts that serve pages or print texts to a person (sign-in page, connector, laptop launcher) read the app's name from
// the same file as the app itself (src/shared/app-brand/app-brand.json). If a copy of a script runs without the source tree next
// to it, it falls back to the original name, so a missing file can never stop a sign-in page from opening.
import { readFileSync } from 'node:fs'

const FALLBACK = { name: 'Orca', dev: 'Orca Dev', build: 'Orca Build' }

function readBrand() {
  try {
    const url = new URL('../../../src/shared/app-brand/app-brand.json', import.meta.url)
    const brand = JSON.parse(readFileSync(url, 'utf8'))
    if (typeof brand.name === 'string' && brand.name && brand.dev && brand.build) {
      return brand
    }
  } catch {
    // fall through to the original name
  }
  return FALLBACK
}

const brand = readBrand()
export const APP_NAME = brand.name
export const APP_DEV_NAME = brand.dev
export const APP_BUILD_NAME = brand.build

// Which app is running, for the pages these scripts write: the Dev connector says dev (it is Dev's), a Build-side script says
// build, anything that does not know keeps the plain name. Same rule as src/shared/app-brand/app-brand.ts.
let running = APP_NAME
export function setAppFlavor(flavor) {
  running = flavor === 'dev' ? APP_DEV_NAME : flavor === 'build' ? APP_BUILD_NAME : APP_NAME
}
export const appNameNow = () => running
