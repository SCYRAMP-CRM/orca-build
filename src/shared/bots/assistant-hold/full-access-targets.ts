// Delete targets that do not wait in Full access.
import { insideOwnFolder, type PathFacts } from './paths'

/** Full access: what is not a file (an environment variable, an alias), and a name built under a
 *  folder of the job's own (`<own>/inst/$Profile`). */
export function passesInFullAccess(target: string, facts: PathFacts): boolean {
  if (/^(env|variable|function|alias):/i.test(target)) {
    return true
  }
  const open = target.search(/[$`*?[%]/)
  if (open === -1) {
    return false
  }
  const fixed = target.slice(0, open).replace(/[^\\/]*$/, '')
  return (
    /^([a-zA-Z]:|\/[a-z])[\\/]/.test(fixed) &&
    !/(^|[\\/])\.\.([\\/]|$)/.test(target) &&
    insideOwnFolder(fixed, facts)
  )
}

/** `\\?\C:\long\path` is the same folder as `C:\long\path`; with `..` it is left as written. */
export const withoutLongPrefix = (path: string): string =>
  /(^|[\\/])\.\.([\\/]|$)/.test(path) ? path : path.replace(/^\\{1,2}\?\\(?=[A-Za-z]:\\)/, '')
