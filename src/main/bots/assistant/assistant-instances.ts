// The Assistant's instances (step 9 of the plan): Home chats with one subject, each starting and
// following its own workers. An instance is an ordinary Home chat; this module only keeps the book of
// them, makes a new one, and hands a job over. The edges (the Agents service, the item store, the
// handoff) are given, so the rules can be tested without a server.
import { randomUUID } from 'node:crypto'
import { runKeyedSerializedOperation } from '../../../shared/concurrency/keyed-serialized-operations'
import type { AssistantBook, AssistantInstance } from './assistant-book'

export const MAX_MADE_INSTANCES = 5
const assignments = new Map<string, Promise<void>>()

export type HomeRow = { sessionId: string; ordinal: number; name: string; main: boolean }

export type InstanceRow = {
  sessionId: string
  name: string
  subject: string
  madeByAssistant: boolean
  openJobs: number
  state: 'busy' | 'free'
}

export type InstanceEdges = {
  /** The owner's Lead Bot Homes, as the Agents list shows them. */
  homes: () => Promise<HomeRow[]>
  /** Makes a new Home named `name`; resolves its row. */
  addHome: (name: string) => Promise<HomeRow>
  /** Whether the item is still open (not done or canceled), by uid. */
  itemOpen: (uid: string) => Promise<boolean>
  book: () => AssistantBook
  updateBook: (change: (book: AssistantBook) => void) => void
}

const norm = (text: string): string =>
  text.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()

const homeName = (home: HomeRow): string => home.name

/** Every Home of the owner's Lead Bot, with its subject and how many open jobs it holds. */
export async function listInstances(edges: InstanceEdges): Promise<InstanceRow[]> {
  const book = edges.book()
  const homes = await edges.homes()
  const rows: InstanceRow[] = []
  for (const home of homes) {
    const known = book.instances.find((entry) => entry.sessionId === home.sessionId)
    const jobs = book.jobs.filter((job) => job.instanceSessionId === home.sessionId)
    let open = 0
    for (const job of jobs) {
      if (await edges.itemOpen(job.itemUid)) {
        open += 1
      }
    }
    rows.push({
      sessionId: home.sessionId,
      name: homeName(home),
      subject: known?.subject ?? '',
      madeByAssistant: known?.madeByAssistant ?? false,
      openJobs: open,
      state: open > 0 ? 'busy' : 'free'
    })
  }
  return rows
}

export type NewInstanceResult = { reused: boolean; instance: AssistantInstance; name: string }

/** A new instance, or the one that already has this subject. At most five are made by the Assistant. */
export async function newInstance(
  edges: InstanceEdges,
  input: { name: string; subject: string },
  now = Date.now()
): Promise<NewInstanceResult> {
  const book = edges.book()
  const same = book.instances.find((entry) => norm(entry.subject) === norm(input.subject))
  if (same) {
    return { reused: true, instance: same, name: same.name }
  }
  if (book.instances.filter((entry) => entry.madeByAssistant).length >= MAX_MADE_INSTANCES) {
    throw new Error(
      `You already have ${MAX_MADE_INSTANCES} instances made by the Assistant, the most there can be. Give the job to one of them.`
    )
  }
  const home = await edges.addHome(input.name)
  const instance: AssistantInstance = {
    sessionId: home.sessionId,
    name: homeName(home),
    subject: input.subject,
    madeByAssistant: true,
    createdAt: now
  }
  edges.updateBook((next) => {
    next.instances = [
      ...next.instances.filter((entry) => entry.sessionId !== home.sessionId),
      instance
    ]
  })
  return { reused: false, instance, name: instance.name }
}

/** Which Home a name or number means: "Home 2", "2", "Emails", or its session id. */
export function findHome(
  homes: readonly HomeRow[],
  book: AssistantBook,
  ref: string
): HomeRow | null {
  const wanted = norm(ref)
  const byId = homes.find((home) => home.sessionId === ref.trim())
  if (byId) {
    return byId
  }
  const number = /^(?:home\s*)?(\d{1,2})$/.exec(wanted)
  if (number) {
    const found = homes.find((home) => home.ordinal === Number(number[1]))
    if (found) {
      return found
    }
  }
  const named = homes.filter((home) => {
    const subject = norm(
      book.instances.find((entry) => entry.sessionId === home.sessionId)?.subject ?? ''
    )
    return norm(homeName(home)) === wanted || (subject !== '' && subject === wanted)
  })
  if (named.length === 1) {
    return named[0]!
  }
  const partial = homes.filter(
    (home) =>
      norm(homeName(home)).includes(wanted) ||
      norm(book.instances.find((entry) => entry.sessionId === home.sessionId)?.subject ?? '') ===
        wanted
  )
  return partial.length === 1 ? partial[0]! : null
}

/** The text a job goes to an instance with. */
export function giveText(input: {
  number: number
  title: string
  subject: string
  request: string
  doneMeans: string
}): string {
  return [
    `The Assistant gives you item #${input.number}, "${input.title}". Your subject: ${input.subject || 'this work'}. The request:\n\n${input.request}\n\nDone means: ${input.doneMeans}`,
    `How to work: plan it, start workers for the work with \`start_worker\` and item ${input.number}, and check what they bring back. Report only on the item: when finished, complete it with a two-line result; when you need the owner, set it to Needs you with one question and choices; when blocked, comment. Do not write progress there. Your owner does not read this chat.`
  ].join('\n\n')
}

export type GiveInput = {
  instance: string
  item: string
  text: string
}

export type GiveEdges = {
  homes: () => Promise<HomeRow[]>
  book: () => AssistantBook
  updateBook: (change: (book: AssistantBook) => void) => void
  /** The item, if it is open and belongs to the Assistant's chat; throws in plain words if not. */
  openItem: (
    ref: string
  ) => Promise<{ uid: string; number: number; title: string; doneMeans: string }>
  /** Item to In progress. */
  setWorking: (uid: string, note: string) => Promise<void>
  /** One handoff to the instance's chat. */
  handOver: (
    instanceSessionId: string,
    subject: string,
    body: string,
    itemUid: string,
    deliveryId: string
  ) => Promise<void>
  /** The chat must run with the hold; asks for a relaunch before its first job. */
  needsHold: (instanceSessionId: string) => void
}

export type GiveResult = { gave: true; instance: string; item: number; first: boolean }

/** A job to an instance. The item stays in the Assistant's chat; the book names who has it. */
export async function giveJob(
  edges: GiveEdges,
  input: GiveInput,
  now = Date.now()
): Promise<GiveResult> {
  const item = await edges.openItem(input.item)
  return runKeyedSerializedOperation(assignments, item.uid, async () => {
    const homes = await edges.homes()
    const book = edges.book()
    const home = findHome(homes, book, input.instance)
    if (!home) {
      throw new Error(
        `No instance or Home matches "${input.instance}". Use assistant_instances to see them.`
      )
    }
    const known = book.instances.find((entry) => entry.sessionId === home.sessionId)
    const owner = book.jobs.find((job) => job.itemUid === item.uid)
    const first = !owner || !!owner.pendingDelivery
    const deliveryId = owner?.pendingDelivery ?? randomUUID()
    if (owner && owner.instanceSessionId !== home.sessionId) {
      throw new Error(`Item ${item.number} is already with another instance. Undo it first.`)
    }
    // A Home that was running without the hold is relaunched before it reads its first job.
    edges.needsHold(home.sessionId)
    if (!owner || !known) {
      edges.updateBook((next) => {
        if (!next.instances.some((entry) => entry.sessionId === home.sessionId)) {
          next.instances.push({
            sessionId: home.sessionId,
            name: homeName(home),
            subject: '',
            madeByAssistant: false,
            createdAt: now
          })
        }
        if (!next.jobs.some((job) => job.itemUid === item.uid)) {
          next.jobs.push({
            itemUid: item.uid,
            instanceSessionId: home.sessionId,
            at: now,
            nudges: 0,
            pendingDelivery: deliveryId
          })
        }
      })
    }
    if (first) {
      await edges.setWorking(item.uid, `Given to ${homeName(home)}.`)
    }
    const body = first
      ? giveText({
          number: item.number,
          title: item.title,
          subject: known?.subject ?? '',
          request: input.text.trim(),
          doneMeans: item.doneMeans
        })
      : `A change to item #${item.number}, "${item.title}":\n\n${input.text.trim()}`
    await edges.handOver(
      home.sessionId,
      first ? `Item #${item.number}: ${item.title}` : `Item #${item.number}: a change`,
      body,
      item.uid,
      deliveryId
    )
    if (first) {
      edges.updateBook((next) => {
        const job = next.jobs.find((row) => row.pendingDelivery === deliveryId)
        if (job) {
          delete job.pendingDelivery
        }
      })
    }
    return { gave: true as const, instance: homeName(home), item: item.number, first }
  })
}

/** A silent instance: its turn ended, the job is open, the item neither Needs you nor Waiting, and
 *  nothing runs or waits for it. Returns the nudges it got, or null when nothing is owed. */
export const NUDGE_TEXT = (number: number): string =>
  `Item #${number} is still open and nothing is running for it. Finish it, ask, or say what blocks you.`
export const MAX_NUDGES = 2

export type JobView = {
  status: 'planned' | 'working' | 'needs_you' | 'waiting' | 'done' | 'canceled'
  /** A linked worker runs, or a start waits in the Assistant's line. */
  hasWork: boolean
}

/** Whether a silent instance is nudged now: open, in progress, nothing running or waiting for it, and
 *  fewer than two nudges so far. */
export function owesNudge(job: { nudges: number }, view: JobView): boolean {
  return view.status === 'working' && !view.hasWork && job.nudges < MAX_NUDGES
}
