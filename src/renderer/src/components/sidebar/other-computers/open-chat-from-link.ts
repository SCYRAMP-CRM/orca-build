import { useEffect } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { translate } from '@/i18n/i18n'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateStructuredAgentSessionById } from '@/lib/agent-session/structured-agent-session-tab-activation'
import { locateChatNamesChat } from '@/web/routes/web-chat-names-client'
import {
  isOrcaSessionId,
  type OrcaSessionId
} from '../../../../../shared/agent-session/identity/orca-session-address'

export const OPEN_CHAT_PARAM = 'openChat'

/** The chat a link asks for: `?openChat=<Orca session id>` on this computer's own Orca page, as the other
 *  computers' lists make it. Anything that is not an Orca session id is ignored. */
export function chatIdFromLocation(search: string): OrcaSessionId | null {
  const value = new URLSearchParams(search).get(OPEN_CHAT_PARAM)
  return value && isOrcaSessionId(value) ? value : null
}

const OPEN_WAIT_MS = 15_000

/** Tries now and after each change to the page's state until it works: a web page hears of its
 *  workspaces and tabs after it starts. A try that fails changes nothing. */
function whenPossible(attempt: () => boolean, gaveUp: () => void): void {
  let trying = false
  let done = false
  const run = (): boolean => {
    // Why the flag: a try that works changes the state, which calls this again.
    if (!done && !trying) {
      trying = true
      done = attempt()
      trying = false
    }
    return done
  }
  if (run()) {
    return
  }
  const stop = useAppStore.subscribe(() => {
    if (run()) {
      clearTimeout(timer)
      stop()
    }
  })
  const timer = setTimeout(() => {
    done = true
    stop()
    gaveUp()
  }, OPEN_WAIT_MS)
}

function sayNotHere(): void {
  toast.info(
    translate(
      'web.otherComputers.chatNotHere',
      'That chat is not open on this computer. Pick it from the list.'
    )
  )
}

/** Opens that chat's workspace, the same way pressing its card in the list does, then its tab. */
async function openChat(chatId: OrcaSessionId): Promise<void> {
  let found: Awaited<ReturnType<typeof locateChatNamesChat>>
  try {
    found = await locateChatNamesChat(chatId)
  } catch (error) {
    console.warn('[open-chat-link] lookup failed', (error as Error).message)
    sayNotHere()
    return
  }
  const { workspaceId, sessionId } = found
  if (!workspaceId) {
    sayNotHere()
    return
  }
  whenPossible(
    () => {
      if (!activateAndRevealWorkspace(workspaceId)) {
        return false
      }
      if (sessionId) {
        whenPossible(
          () => activateStructuredAgentSessionById({ worktreeId: workspaceId, sessionId }),
          () => console.warn('[open-chat-link] the chat has no tab here')
        )
      }
      return true
    },
    () => {
      console.warn('[open-chat-link] no workspace to open')
      sayNotHere()
    }
  )
}

/** Opens the chat a link names, once this page has its workspaces, then takes the request out of the
 *  address bar so a reload does not open it again. */
export function useOpenChatFromLink(): void {
  useEffect(() => {
    const chatId = chatIdFromLocation(window.location.search)
    if (!chatId) {
      return
    }
    const url = new URL(window.location.href)
    url.searchParams.delete(OPEN_CHAT_PARAM)
    window.history.replaceState(window.history.state, '', url)
    const open = (): void => void openChat(chatId)
    if (useAppStore.getState().startupWorktreeRefreshCompleted) {
      open()
      return
    }
    const stop = useAppStore.subscribe((state) => {
      if (state.startupWorktreeRefreshCompleted) {
        stop()
        open()
      }
    })
    return stop
  }, [])
}
