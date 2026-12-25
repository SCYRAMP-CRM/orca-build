import type {
  ChatNameEntry,
  ChatNamesProblem,
  ChatNamesSignInAnswer,
  ChatNamesSignInFailure,
  ChatNamesStatus
} from '../../shared/chat-names/chat-names-contract'
import {
  ChatNamesCrmError,
  chatNamesCrmUrl,
  disconnectFromCrm,
  sendChatNames
} from './chat-names-crm'
import {
  readChatNamesState,
  removeChatNamesState,
  writeChatNamesState,
  type ChatNamesWrite,
  type ChatNamesState
} from './chat-names-state-file'
import { signInToCrm, type SignInToCrm } from './chat-names-sign-in'
import { readComputerAddresses, writeComputerAddress } from './computer-addresses-file'
import { computerName, readOrCreateComputerId } from './computer-identity'

/** How often this computer looks at its chats. */
export const CHECK_EVERY_MS = 15_000
/** With nothing new here it still asks this often, to see the other computers' changes. */
export const ASK_EVERY_MS = 60_000
/** Right after a start the chats are still being restored; an early list would be short. */
export const FIRST_CHECK_MS = 30_000

export type ChatNamesSource = () => Promise<ChatNameEntry[]>

/** Is this computer's code one of the account's live computers? A code is `<key id>.<secret>`, and
 *  the account lists each computer by its key id. */
function codeIsListed(
  code: string,
  computers: ChatNamesStatus['computers'],
  deviceId: string
): boolean {
  const keyId = code.split('.')[0]
  return computers.some((computer) => computer.id === keyId && computer.deviceId === deviceId)
}

/** Why the first send of a new sign-in did not go through, as the sign-in says it. */
function signInFailureOf(problem: ChatNamesProblem): ChatNamesSignInFailure {
  if (problem === 'not-set-up' || problem === 'offline') {
    return problem
  }
  return 'not-allowed'
}

function withoutFloor(chat: ChatNameEntry): ChatNameEntry {
  const { projectName: _projectName, ...rest } = chat
  return rest
}

/** Keeps the CRM's rows for this computer equal to its chats, and this computer's copy of
 *  everyone of its person's chats. Nothing runs until its person signs in or enters a code. */
export class ChatNamesService {
  private timer: ReturnType<typeof setTimeout> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private lastSent: { key: string; at: number } | null = null
  private stopped = false
  /** Set when the CRM refused a send that carried project names (a backend from before item 77): this
   *  run then sends names without them, so the list keeps working. */
  private withoutProjectNames = false

  constructor(
    private readonly userDataPath: string,
    private readonly source: ChatNamesSource,
    private readonly persist: ChatNamesWrite,
    private readonly crmUrl: () => string = chatNamesCrmUrl,
    private readonly now: () => number = Date.now,
    private readonly crmSignIn: SignInToCrm = (username, password) =>
      signInToCrm(crmUrl(), username, password)
  ) {}

  start(): void {
    this.stopped = false
    this.schedule(FIRST_CHECK_MS)
  }

  stop(): void {
    this.stopped = true
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  async status(): Promise<ChatNamesStatus> {
    const state = await readChatNamesState(this.userDataPath)
    return {
      connected: state !== null && state.problem !== 'disconnected',
      thisDeviceId: state ? await readOrCreateComputerId(this.userDataPath) : null,
      thisComputerName: computerName(),
      lastSentAt: state?.lastSentAt ?? null,
      problem: state?.problem ?? null,
      computers: state?.computers ?? [],
      chats: state?.chats ?? [],
      addresses: await readComputerAddresses(this.userDataPath),
      signIn: {
        name: state && state.problem !== 'disconnected' ? (state.account ?? null) : null
      }
    }
  }

  /** Connects this computer to the account of the person who signs in. The sign-in itself lasts only
   *  as long as this call: what stays is the computer's key, as with a code. */
  signIn(username: string, password: string): Promise<ChatNamesSignInAnswer> {
    return this.inTurn(async () => {
      const failure = await this.connectAs(username, password)
      if (!failure) {
        this.schedule(CHECK_EVERY_MS)
      }
      return { failure, status: await this.status() }
    })
  }

  /** A connection that already sends to this account is kept as it is. Otherwise a new key replaces
   *  what was there, and only once the CRM has taken a first list with it. */
  private async connectAs(
    username: string,
    password: string
  ): Promise<ChatNamesSignInFailure | null> {
    const person = await this.crmSignIn(username, password)
    if ('failure' in person) {
      return person.failure
    }
    const before = await readChatNamesState(this.userDataPath)
    // A code bound to another computer is not this one's to remove; a refused one removes nothing.
    const usable =
      before && before.problem !== 'disconnected' && before.problem !== 'other-computer'
        ? before
        : null
    const deviceId = await readOrCreateComputerId(this.userDataPath)
    if (usable && codeIsListed(usable.code, person.list.computers, deviceId)) {
      await writeChatNamesState(this.persist, this.userDataPath, {
        ...usable,
        ...person.list,
        account: person.name
      })
      return null
    }
    let chats: ChatNameEntry[]
    try {
      chats = await this.source()
    } catch {
      return 'not-ready'
    }
    const made = await person.makeComputerCode()
    if ('failure' in made) {
      return made.failure
    }
    let answer: Awaited<ReturnType<typeof sendChatNames>>
    try {
      answer = await this.sendList(made.code, chats)
    } catch (error) {
      return signInFailureOf(error instanceof ChatNamesCrmError ? error.problem : 'offline')
    }
    this.lastSent = { key: JSON.stringify(chats), at: this.now() }
    await writeChatNamesState(this.persist, this.userDataPath, {
      ...answer,
      code: made.code,
      account: person.name,
      problem: null,
      lastSentAt: new Date(this.now()).toISOString()
    })
    if (usable) {
      // Another person's account, or a code never used: its names from this computer go.
      await disconnectFromCrm(this.crmUrl(), usable.code).catch(() => {})
    }
    return null
  }

  /** Saves where another computer's Orca opens (`null` forgets it). Nothing is sent to the CRM. */
  setComputerAddress(deviceId: string, address: string | null): Promise<ChatNamesStatus> {
    return this.inTurn(async () => {
      if (!(await writeComputerAddress(this.persist, this.userDataPath, deviceId, address))) {
        throw new Error('That is not a web address')
      }
      return this.status()
    })
  }

  connect(code: string): Promise<ChatNamesStatus> {
    return this.inTurn(async () => {
      await writeChatNamesState(this.persist, this.userDataPath, {
        code,
        lastSentAt: null,
        problem: null,
        computers: [],
        chats: []
      })
      this.lastSent = null
      await this.send()
      this.schedule(CHECK_EVERY_MS)
      return this.status()
    })
  }

  /** Forgets the key and the copy here, and asks the CRM to remove this computer's names. */
  disconnect(): Promise<ChatNamesStatus> {
    return this.inTurn(async () => {
      const state = await readChatNamesState(this.userDataPath)
      if (state && state.problem !== 'disconnected') {
        try {
          await disconnectFromCrm(this.crmUrl(), state.code)
        } catch (error) {
          // A refused key has nothing left to remove; anything else must be tried again.
          if (!(error instanceof ChatNamesCrmError && error.problem === 'disconnected')) {
            const problem = error instanceof ChatNamesCrmError ? error.problem : 'offline'
            await writeChatNamesState(this.persist, this.userDataPath, { ...state, problem })
            return this.status()
          }
        }
      }
      await removeChatNamesState(this.userDataPath)
      this.lastSent = null
      return this.status()
    })
  }

  /** One look at the chats; sends when they changed, after a failure, or to hear the others. */
  check(): Promise<void> {
    return this.inTurn(() => this.send())
  }

  private inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = this.queue.then(run, run)
    this.queue = next.catch(() => {})
    return next
  }

  private schedule(delay: number): void {
    if (this.stopped) {
      return
    }
    if (this.timer) {
      clearTimeout(this.timer)
    }
    this.timer = setTimeout(() => {
      void this.check()
        .catch((error) => console.warn('[chat-names] check failed:', (error as Error).message))
        .finally(() => this.schedule(CHECK_EVERY_MS))
    }, delay)
    this.timer.unref?.()
  }

  private async send(): Promise<void> {
    const state = await readChatNamesState(this.userDataPath)
    if (!state || state.problem === 'disconnected') {
      return
    }
    const chats = await this.source()
    const key = JSON.stringify(chats)
    if (
      !state.problem &&
      this.lastSent?.key === key &&
      this.now() - this.lastSent.at < ASK_EVERY_MS
    ) {
      return
    }
    let next: ChatNamesState
    try {
      const answer = await this.sendList(state.code, chats)
      this.lastSent = { key, at: this.now() }
      next = {
        ...state,
        ...answer,
        problem: null,
        lastSentAt: new Date(this.now()).toISOString()
      }
    } catch (error) {
      const problem: ChatNamesProblem =
        error instanceof ChatNamesCrmError ? error.problem : 'offline'
      next = { ...state, problem }
    }
    await writeChatNamesState(this.persist, this.userDataPath, next)
  }

  /** This computer's whole list to the account `code` belongs to; answers that account's list. */
  private async sendList(code: string, chats: ChatNameEntry[]): ReturnType<typeof sendChatNames> {
    const send = async (list: ChatNameEntry[]): ReturnType<typeof sendChatNames> =>
      sendChatNames(this.crmUrl(), code, {
        deviceId: await readOrCreateComputerId(this.userDataPath),
        computerName: computerName(),
        chats: list
      })
    if (this.withoutProjectNames) {
      return send(chats.map(withoutFloor))
    }
    try {
      return await send(chats)
    } catch (error) {
      if (
        !(error instanceof ChatNamesCrmError && error.problem === 'refused') ||
        chats.every((chat) => !chat.projectName)
      ) {
        throw error
      }
      // A backend from before item 77 refuses the field it does not know: send the names without it.
      const answer = await send(chats.map(withoutFloor))
      this.withoutProjectNames = true
      return answer
    }
  }
}
