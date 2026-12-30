/** Partial SDK and runtime records used by the isolated Assistant tests. */
export function assistantFixture<T>(record: unknown): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests supply the members read by each real handler and replace the rest of the host.
  return record as T
}
