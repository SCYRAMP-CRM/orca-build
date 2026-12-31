// Small readers shared by the tool rules.
export const word = (args: readonly string[], index: number): string =>
  (args[index] ?? '').toLowerCase()
export const plain = (args: readonly string[]): string[] => args.filter((a) => !a.startsWith('-'))
export const anyFlag = (args: readonly string[], re: RegExp): boolean =>
  args.some((a) => re.test(a))

/** What follows `cmd /c` as one line. A word with spaces was quoted when it reached cmd, and stays
 *  one word: `rmdir /s /q "C:\a b"` names one folder. */
export function cmdLine(rest: readonly string[]): string {
  // A first word with spaces is itself the whole line, so nothing after it is quoted.
  if (rest.length < 2 || /\s/.test(rest[0]!)) {
    return rest.join(' ')
  }
  return rest
    .map((word, i) =>
      // A backslash before the closing quote would swallow the words after it.
      i > 0 && /\s/.test(word) && !word.includes('"') ? `"${word.replace(/\\+$/, '')}"` : word
    )
    .join(' ')
}
