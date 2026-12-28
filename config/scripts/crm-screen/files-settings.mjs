import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// The two switches of the Files page, both OFF unless the owner turns them on. They live in one small file of this computer's
// profile folder (files-page.json), read again every few seconds, so changing one needs no restart:
//   { "show": true, "allowSaving": false }
//   show         the page and its menu entry exist; false (or no file) = the server answers nothing for the page
//   allowSaving  the server accepts new versions; false = every write is refused on the server, whatever the page shows
// A file that cannot be read, is not JSON, or holds anything but those two true/false values turns BOTH off and says why.

export const SETTINGS_FILE = 'files-page.json'
export const MAPPING_FILE = 'files-mapping.json'
const CACHE_MS = 3000
const OFF = { show: false, saving: false, state: 'off', problem: null }

export function parseSettings(raw) {
  let data
  try {
    data = JSON.parse(String(raw).replace(/^\uFEFF/u, ''))
  } catch {
    return {
      ...OFF,
      state: 'bad',
      problem: 'files-page.json is not valid JSON. Both switches are off.'
    }
  }
  const keys = data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data) : null
  if (
    !keys ||
    keys.some((k) => k !== 'show' && k !== 'allowSaving') ||
    ('show' in data && typeof data.show !== 'boolean') ||
    ('allowSaving' in data && typeof data.allowSaving !== 'boolean')
  ) {
    return {
      ...OFF,
      state: 'bad',
      problem:
        'files-page.json must look like { "show": true, "allowSaving": false } and nothing else. Both switches are off.'
    }
  }
  return {
    show: data.show === true,
    // Saving without showing makes no sense: it is off unless the page is shown.
    saving: data.show === true && data.allowSaving === true,
    state: data.show === true ? 'on' : 'off',
    problem: null
  }
}

/** A reader for the settings file in `dir` (the profile folder). Never throws; no file means both off. */
export function createSettingsReader(dir, now = Date.now) {
  let cached = null
  return function read() {
    if (!dir) {
      return OFF
    }
    const at = now()
    if (cached && at - cached.at < CACHE_MS) {
      return cached.value
    }
    const file = join(dir, SETTINGS_FILE)
    let value
    try {
      const info = statSync(file)
      value =
        !info.isFile() || info.size > 4096
          ? {
              ...OFF,
              state: 'bad',
              problem: 'files-page.json cannot be used. Both switches are off.'
            }
          : parseSettings(readFileSync(file, 'utf8'))
    } catch (error) {
      value =
        error?.code === 'ENOENT'
          ? OFF
          : {
              ...OFF,
              state: 'bad',
              problem: 'files-page.json cannot be read. Both switches are off.'
            }
    }
    cached = { at, value }
    return value
  }
}
