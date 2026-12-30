import type { Bot } from '../../shared/bot-types'
import type { Repo } from '../../shared/repository/repo-types'
import { getBotFloorDisabledSkills, type BotFloorRuntimeEnvStore } from './bot-project-runtime-env'
import { linkedSkillListing, linkedSkillFloors } from './bot-skill-projects'
import { linkedSkillsSection } from '../native-chat/native-chat-skill-roots'

/** What a turn is told about the bot's linked skills: only the names while the running agent has not
 *  loaded the folder, and the folder brought up to date first when it rereads it. */
export function linkedSkillsListed(from: {
  store: () => { getRepos: () => readonly Repo[] } & BotFloorRuntimeEnvStore
  sessionBot: (botId: string, sessionId: string) => Bot | undefined
  liveSkills: ReadonlySet<string>
  linkedFolder: (botId: string, sessionId: string) => string
}): (botId: string, floors: readonly string[], sessionId: string) => Promise<string | null> {
  return async (botId, floors, sessionId) => {
    const store = from.store()
    const repos = store.getRepos()
    const bot = from.sessionBot(botId, sessionId)
    const disabled = bot ? getBotFloorDisabledSkills(bot, store) : undefined
    if (!from.liveSkills.has(sessionId)) {
      const linked = await linkedSkillListing(floors, repos, disabled)
      return linkedSkillsSection(linked, linked)
    }
    // The running agent rereads the folder, so it is brought up to date before the names go.
    const linked = await linkedSkillFloors(
      { skillProjects: [...floors] },
      repos,
      from.linkedFolder(botId, sessionId),
      disabled
    )
    return linkedSkillsSection(linked.projects, [], true)
  }
}
