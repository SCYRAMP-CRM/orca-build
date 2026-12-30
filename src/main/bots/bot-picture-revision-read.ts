import type { BotPictureRevision } from '../../shared/bot-avatar'
import type { BotControllerDependencies } from './bot-controller'
import { requireBotStore, requireStoredBot } from './bot-controller-store'
import { knownBotPicture, readBotHomePicture } from './bot-avatar-revision'

/** The picture revision a client has not seen yet, read under the controller's own queue (`serialize`). */
export async function readPictureRevision(
  deps: BotControllerDependencies,
  serialize: <T>(work: () => Promise<T>) => Promise<T>,
  botId: string,
  seen: number,
  epoch?: string
): Promise<BotPictureRevision> {
  const store = requireBotStore(deps.getStore())
  const listed = requireStoredBot(store, botId)
  const home = await readBotHomePicture(deps, listed)
  return serialize(async () => {
    const currentStore = requireBotStore(deps.getStore())
    const current = requireStoredBot(currentStore, botId)
    if (
      current !== listed ||
      (listed.avatarRevision ?? 0) !== seen ||
      listed.avatarRevisionEpoch !== epoch
    ) {
      return { revision: seen, epoch }
    }
    const bot = knownBotPicture(home)
    if (listed !== bot) {
      currentStore.saveBot(bot)
      deps.notifyBotsWritten(false)
    }
    return { revision: bot.avatarRevision ?? 0, epoch: bot.avatarRevisionEpoch }
  })
}
