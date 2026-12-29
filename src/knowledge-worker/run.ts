import { applyPlan, type Numbers } from './apply-plan.ts'
import { arrange } from './arrange.ts'
import { type DailyTokens, limitToday, spentToday, withBudget } from './claude.ts'
import { findNotices, sendNotices } from './notices.ts'
import { settleOldFacts } from './old-facts.ts'
import { readMain } from './outline.ts'
import { placePieces } from './place-pieces.ts'
import { makePlan, type Memory, type PlanSettings } from './rules/plan.ts'
import { listChats, type OrcaItem, readChat, readItems } from './sources/orca-store.ts'
import { newestFirst, textUnits } from './sources/text-units.ts'
import { chatUnit, hashOf, itemUnit } from './sources/units.ts'
import type { WorkerState } from './state.ts'
import { type Claude, type Engine, StopForNow, type Unit } from './types.ts'
import { understand } from './understand.ts'
import { planItems, sortItems } from './work-items.ts'

export type RunSettings = {
  rootName: string
  /** What the owner said the tree starts from. */
  start: PlanSettings['start']
  projectsIn?: PlanSettings['projectsIn']
  /** Orca's data folder; null leaves issues and chats out. */
  orcaData: string | null
  stopAtWeekPercent: number
  dailyTokens: DailyTokens
  /** How far back chats are read in one night, and how many; 0 reads none. */
  chatDays: number
  chatsANight: number
}
export type Reader = (state: WorkerState, engine: Engine, numbers: Numbers) => Promise<void>

/** `night` arranges Main and tells people; `light` only takes in what changed. */
export type RunKind = 'night' | 'light'
export type RunResult = { numbers: Numbers; stopped: string | null; version: string | null }

/**
 * One run, from the sources to the tree. Every step can be done again: a run that broke off is simply started again and goes on with
 * what is missing. Where Claude may not be used any more, all steps without Claude still happen.
 */
export async function runOnce(
  parts: {
    engine: Engine
    claude: Claude
    state: WorkerState
    read: Reader
    settings: RunSettings
  },
  kind: RunKind,
  stopped: () => boolean = () => false
): Promise<RunResult> {
  const { engine, state, settings } = parts
  const numbers: Numbers = {}
  const run = state.startRun(kind)
  let step = 'read'
  let stop: string | null = null
  let version: string | null = null
  const claude = withBudget(
    parts.claude,
    engine,
    {
      stopAtWeekPercent: settings.stopAtWeekPercent,
      tokensToday: () => limitToday(state, settings.dailyTokens),
      spend: (tokens) => spentToday(state, tokens)
    },
    (answer, today) => {
      numbers.claudeCalls = (numbers.claudeCalls ?? 0) + 1
      numbers.tokensIn = (numbers.tokensIn ?? 0) + answer.tokensIn
      numbers.tokensOut = (numbers.tokensOut ?? 0) + answer.tokensOut
      numbers.usedToday = today.used
      numbers.leftToday = today.left
    }
  )
  /** Runs a step that needs Claude; when Claude must stop, the later ones are not even asked. */
  const thinking = async (name: string, work: () => Promise<void>): Promise<void> => {
    if (stop || stopped()) {
      return
    }
    step = name
    state.noteRun(run, step, numbers)
    try {
      await work()
    } catch (error) {
      if (!(error instanceof StopForNow)) {
        throw error
      }
      stop = error.message
    }
  }
  try {
    state.noteRun(run, step, numbers)
    await parts.read(state, engine, numbers)
    const entries = state.records()
    numbers.records = entries.length
    const items = settings.orcaData ? readItems(settings.orcaData, 0) : []
    numbers.issues = items.length
    const memory: Memory = {
      placed: (key) => state.mark(`place:${key}`),
      spots: (key) => JSON.parse(state.mark(`spot:${key}`) ?? 'null')
    }
    const plan = makePlan(entries, settings, memory)
    await thinking('sort issues', () => sortItems(claude, state, plan, items, numbers))
    planItems(plan, state, items)
    step = 'write records'
    state.noteRun(run, step, numbers)
    let ids = await applyPlan(engine, state, plan, numbers)
    await thinking('place tasks', async () => {
      const waiting = plan.looseTasks.filter((task) => state.mark(`place:${task.key}`) === null)
      numbers.tasksWaiting = waiting.length
      const spots = await readMain(engine)
      const keys = new Map([...ids].map(([key, id]) => [id, key]))
      await placePieces(claude, spots, waiting, (found) => {
        for (const [task, node] of found) {
          state.setMark(`place:${task}`, (node && keys.get(node)) ?? 'root')
        }
        numbers.tasksPlaced = (numbers.tasksPlaced ?? 0) + found.size
      })
    })
    if (numbers.tasksPlaced) {
      const again = makePlan(entries, settings, memory)
      planItems(again, state, items)
      ids = await applyPlan(engine, state, again, numbers)
    }
    const nodeOf = (key: string): string | null => ids.get(key) ?? null
    const texts = textUnits(entries, nodeOf)
    const readable = new Set(texts.map((unit) => unit.key))
    const reworded = new Set(
      texts
        .filter(
          (unit) =>
            state.knows(unit.key) && !state.isDone(unit.key, hashOf(`${unit.title}\n${unit.text}`))
        )
        .map((unit) => unit.key)
    )
    await thinking('read texts', async () => {
      const spots = await readMain(engine)
      const topics = items.map((item) => itemUnit(item, nodeOf(linkNode(plan, item))))
      await understand(
        engine,
        claude,
        state,
        spots,
        [...texts, ...newestFirst(topics.filter((unit) => unit !== null))],
        numbers,
        stopped
      )
    })
    if (settings.orcaData && settings.chatsANight > 0) {
      await thinking('read chats', () => readChats({ ...parts, claude }, numbers, stopped))
    }
    if (!stop) {
      step = 'old facts'
      await settleOldFacts(engine, plan, readable, reworded, numbers)
    }
    if (kind === 'night') {
      const news = newsOf(numbers)
      await thinking('arrange', async () => {
        const about = new Map<string, string>()
        for (const node of plan.nodes) {
          const id = ids.get(node.key)
          if (id && node.facts.length > 0) {
            about.set(id, node.facts.map((fact) => fact.text).join(' '))
          }
        }
        const byRecord = new Set(
          plan.spots.map((spot) => ids.get(spot.key)).filter((id) => id !== undefined)
        )
        version = (await arrange(engine, claude, state, about, byRecord, news, numbers, stopped))
          .version
      })
      if (!version && news) {
        version = (
          await engine.call('main.apply', {
            title: news.slice(0, -1),
            why: 'Taken over from the records as they are now. Nothing was put in another place.'
          })
        ).version
      }
      if (!stopped()) {
        step = 'notices'
        const root = nodeOf('root')
        if (root) {
          numbers.notices = await sendNotices(
            engine,
            state,
            findNotices(entries, items, nodeOf, root, numbers.questions ?? 0)
          )
        }
      }
    }
    step = stopped() ? 'stopped' : stop ? 'waits for tomorrow' : 'done'
    return { numbers, stopped: stopped() ? 'Stopped by hand.' : stop, version }
  } catch (error) {
    step = `failed at ${step}`
    throw error
  } finally {
    await claude.end()
    state.noteRun(run, step, numbers, true)
  }
}

/** What tonight's records brought to Main, in one sentence; empty when nothing came or went. */
function newsOf(numbers: Numbers): string {
  const said = [
    [numbers.nodesAdded, 'new'],
    [numbers.removed, 'gone from the records'],
    [numbers.renamed, 'renamed as in the records']
  ].filter(([count]) => Number(count) > 0)
  return said.length > 0 ? `${said.map(([count, what]) => `${count} ${what}`).join(', ')}.` : ''
}

/** The node an issue hangs on, as the plan has it. */
function linkNode(
  plan: { links: { node: string; ref: { kind: string; id: string } }[] },
  item: OrcaItem
): string {
  return (
    plan.links.find((link) => link.ref.kind === 'orca_item' && link.ref.id === item.uid)?.node ??
    'orca:product'
  )
}

/** The owner's own chats, newest first: this week in the first nights, then further back while nothing new waits. */
async function readChats(
  parts: { engine: Engine; claude: Claude; state: WorkerState; settings: RunSettings },
  numbers: Numbers,
  stopped: () => boolean
): Promise<void> {
  const { engine, claude, state, settings } = parts
  const data = settings.orcaData!
  const spots = await readMain(engine)
  const chats = listChats(data, Date.now() - settings.chatDays * 864e5)
  let pool: { units: Unit[]; marks: [string, string][] } = { units: [], marks: [] }
  // Pieces of several chats go into one question: every question carries the list of places, and that list is what costs.
  const flush = async (): Promise<boolean> => {
    await understand(engine, claude, state, spots, pool.units, numbers, stopped)
    if (
      !pool.units.every((unit) => state.isDone(unit.key, hashOf(`${unit.title}\n${unit.text}`)))
    ) {
      return false
    }
    for (const [name, value] of pool.marks) {
      state.setMark(name, value)
    }
    numbers.chats = (numbers.chats ?? 0) + pool.marks.length
    pool = { units: [], marks: [] }
    return true
  }
  for (const chat of chats.slice(0, settings.chatsANight)) {
    if (stopped()) {
      return
    }
    const mark = `chat:${chat.id}:${chat.epoch}`
    const [lastActivity, ordinal] = (state.mark(mark) ?? '0:-1').split(':').map(Number) as [
      number,
      number
    ]
    if (lastActivity >= chat.lastActivity) {
      continue
    }
    const { turns, last } = readChat(data, chat, ordinal)
    numbers.chatTurns = (numbers.chatTurns ?? 0) + turns.length
    pool.units.push(...turns.map(chatUnit).filter((unit): unit is Unit => unit !== null))
    pool.marks.push([mark, `${chat.lastActivity}:${last}`])
    if (pool.units.reduce((sum, unit) => sum + unit.text.length, 0) > 40_000 && !(await flush())) {
      return
    }
  }
  if (pool.marks.length > 0) {
    await flush()
  }
}
