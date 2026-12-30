// What a Claude stream message says about a subscription chat: a model call, the account's limit
// windows, or a reply's end.

import { claudeRecord } from '../claude/structured/journal/claude-structured-item-translation'
import { isRootClaudeFrame } from '../claude/structured/turns/claude-turn-opening'
import { readClaudeRateLimitEventWindows } from '../claude/structured/lifecycle/claude-structured-acquisition-message'
import type { ClaudeStatusLineWindow } from '../../shared/agent-usage/rate-limits/claude-statusline-rate-limits'
import type { ClaudeSubscriptionFrame } from './claude-subscription-chat'

/** Claude names reset times in seconds; the service and Orca count in ms. */
const resetMs = (seconds: unknown): number | null =>
  typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null

export function claudeSubscriptionFrame(
  message: Record<string, unknown>
): ClaudeSubscriptionFrame | null {
  if (!isRootClaudeFrame(message)) {
    return null
  }
  if (message.type === 'assistant') {
    return { kind: 'call' }
  }
  if (message.type === 'result') {
    return { kind: 'reply-ended' }
  }
  if (message.type !== 'rate_limit_event') {
    return null
  }
  const info = claudeRecord(message.rate_limit_info)
  const windows = readClaudeRateLimitEventWindows(message)
  const read = (window: ClaudeStatusLineWindow | null | undefined) =>
    typeof window?.used_percentage === 'number'
      ? { percent: window.used_percentage, resetsAt: resetMs(window.resets_at) }
      : null
  return {
    kind: 'limits',
    fiveHour: read(windows?.fiveHour),
    week: read(windows?.sevenDay),
    ...(info?.status === 'rejected'
      ? {
          rejected: {
            resetsAt: resetMs(info.resetsAt),
            ...(info.rateLimitType === 'seven_day' ? { window: 'week' as const } : {}),
            ...(info.rateLimitType === 'five_hour' ? { window: 'fiveHour' as const } : {})
          }
        }
      : {})
  }
}
