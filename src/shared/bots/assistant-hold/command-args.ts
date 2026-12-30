// Small readers shared by the tool rules.
export const word = (args: readonly string[], index: number): string =>
  (args[index] ?? '').toLowerCase()
export const plain = (args: readonly string[]): string[] => args.filter((a) => !a.startsWith('-'))
export const anyFlag = (args: readonly string[], re: RegExp): boolean =>
  args.some((a) => re.test(a))
