import type { Bot } from '../../shared/bot-types'

/** The host's bots at install move their saved tool values out now, not when each next launches. */
export function scrubBotsAtInstall(
  scrub: ((bot: Bot) => Promise<void>) | undefined,
  bots: readonly Bot[] | undefined
): void {
  if (!scrub) {
    return
  }
  void Promise.allSettled((bots ?? []).map((bot) => scrub(bot))).then((results) => {
    for (const result of results) {
      if (result.status === 'rejected') {
        console.warn(
          "[bots] moving a bot's saved tool values failed; its next launch retries",
          result.reason
        )
      }
    }
  })
}
