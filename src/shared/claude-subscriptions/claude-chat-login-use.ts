// How much of its limits the login a Claude chat is on has used, as last heard. Claude gives percentages only; no name and no
// token is here.

export type ClaudeChatUseWindow = {
  /** Percent of the window used; it can pass 100. */
  percent: number
  /** When the window resets, ms; null where no time was named. */
  resetsAt: number | null
}

export type ClaudeChatLoginUse = {
  /** The login the chat's agent holds (`crm`: a subscription the CRM gave); between replies, the one its next reply takes. */
  login: 'crm' | 'local'
  /** Null while nothing is known, or once the window it described has reset: never a made-up 0. */
  week: ClaudeChatUseWindow | null
  fiveHour: ClaudeChatUseWindow | null
}
