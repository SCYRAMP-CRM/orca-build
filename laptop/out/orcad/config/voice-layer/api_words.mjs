// What the voice says when the Claude API way cannot answer, and how an API failure becomes one of those sentences (item 357).
import { KEY_WORDS } from './api_key.mjs'

/** What the voice says, one short sentence each. The key and Anthropic's own words are never part of them. */
export const WORDS = {
  ...KEY_WORDS,
  bad_key: "Claude didn't accept the API key. Please save a new one.",
  forbidden: 'This API key is not allowed to use that model.',
  no_money: 'The API account has no money left.',
  spend_cap: 'The API spending limit has been reached.',
  rate_limit: 'Claude says there are too many requests. Please wait a moment and try again.',
  overloaded: 'Claude is overloaded just now. Please try again in a moment.',
  server: 'Claude had a fault on its side. Please try again.',
  network: "I can't reach Claude over the network.",
  slow: 'Claude took too long to answer.',
  refusal: "Claude's safety check stopped that answer. Please put it another way.",
  too_large: 'That was too much text for Claude at once.',
  invalid: 'Claude rejected that request.',
  no_model: "Claude doesn't know that model name.",
  budget: 'The API test budget is used up, so I have stopped.',
  no_room: 'Claude ran out of room before it could answer.',
  not_open: 'The conversation is not open.'
}
/** Faults that will happen again on the next request until something changes: the voice does not ask again by itself. */
export const STICKY = new Set([
  'bad_key',
  'forbidden',
  'no_money',
  'spend_cap',
  'budget',
  'no_key',
  'key_unreadable',
  'no_model'
])

/** Said to the voice as it is (409), not a fault of this connector (502). */
export class Fault extends Error {
  constructor(kind, status = 0) {
    super(WORDS[kind] ?? WORDS.server)
    this.kind = kind
    this.status = status
  }
}

/** What an error response means, as a kind from WORDS. Only the status, the type and the code are read, never shown. */
export function classify(status, body) {
  const type = body?.error?.type ?? ''
  const code = body?.error?.details?.error_code ?? ''
  const text = String(body?.error?.message ?? '')
  if (status === 401 || type === 'authentication_error') {
    return 'bad_key'
  }
  if (status === 402 || type === 'billing_error' || /credit balance|billing|payment/i.test(text)) {
    return 'no_money'
  }
  if (/spend_limit|spend limit/i.test(`${code} ${text}`)) {
    return 'spend_cap'
  }
  if (status === 403 || type === 'permission_error') {
    return 'forbidden'
  }
  if (status === 404 || type === 'not_found_error') {
    return 'no_model'
  }
  if (status === 413 || type === 'request_too_large') {
    return 'too_large'
  }
  if (status === 429 || type === 'rate_limit_error') {
    return 'rate_limit'
  }
  if (status === 529 || type === 'overloaded_error') {
    return 'overloaded'
  }
  if (status >= 500 || type === 'api_error' || type === 'timeout_error') {
    return 'server'
  }
  return 'invalid'
}
