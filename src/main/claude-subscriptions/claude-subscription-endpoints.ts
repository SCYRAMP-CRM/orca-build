// Where a stand-in Anthropic API may be for a test of a private server. The subscriptions come from the CRM at the address
// the owner's CRM sign-in already uses (local-entry), so no setting here can send a credential anywhere else.

export function isLoopbackUrl(raw: string): boolean {
  try {
    const { hostname, protocol } = new URL(raw)
    return (
      (protocol === 'http:' || protocol === 'https:') &&
      (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]')
    )
  } catch {
    return false
  }
}

/** A stand-in Anthropic API for tests of a private server; loopback only. */
export function claudeSubscriptionTestApiUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.ORCA_SUBSCRIPTION_TEST_API_URL?.trim()
  return url && isLoopbackUrl(url) ? url : null
}
