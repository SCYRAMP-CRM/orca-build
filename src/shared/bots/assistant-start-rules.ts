// What the Assistant's tree may start, and when it waits in line (step 6 of the plan). Pure: the
// gate reads the records and calls this.

const noteWith = (limits: string): string =>
  [
    '',
    '---',
    `After each step, and at least every 5 minutes, write one plain line of progress with \`update_task_progress\`: what you just did and what comes next. Prepare everything you can yourself. ${limits} Use \`<temp>\\orca-worker-<your dispatch id>\` for temporary files. If your workspace is shared, make a folder \`work\\<item number>\` in it and stay inside.`
  ].join('\n')

/** The note every tree worker is given, so the Assistant's list always has a plain line to show. An
 *  instruction only: nothing stops the job. */
export const ASSISTANT_WORKER_NOTE = noteWith(
  "Go live, make something public, pay, write to a person or delete other people's things only when the owner asked for that."
)

/** The same note while the extra check is on. */
export const ASSISTANT_HELD_WORKER_NOTE = noteWith(
  'Going live, making something public, paying, deleting and sending to a person are stopped by Orca until the owner says yes; do not look for a way around it.'
)

export const assistantWorkerNote = (holdJobs: boolean): string =>
  holdJobs ? ASSISTANT_HELD_WORKER_NOTE : ASSISTANT_WORKER_NOTE

export type StartCaller =
  | 'assistant'
  | 'instance-in-assistant-turn'
  | 'instance-own-turn'
  | 'worker'
  | 'other'

export type StartAsk = {
  caller: StartCaller
  on?: string | undefined
  agent?: string | undefined
  /** An existing terminal is reused. */
  terminal?: string | undefined
  /** Orca would start this in a terminal, not a chat. */
  inTerminal: boolean
  /** The tree's own workers with status pending or dispatched, helpers included. */
  active: number
  maxWorkers: number
  /** The extra check is on. It is Claude's alone, so then no other agent may be a worker. */
  holdJobs?: boolean
}

export type StartDecision =
  | { act: 'pass' }
  | { act: 'tree' }
  | { act: 'queue' }
  | { act: 'free' }
  | { act: 'refuse'; say: string }

const only = 'Workers of the Assistant run as Claude or Codex chats on this computer. '
const heldOnly = 'Workers of the Assistant run as Claude chats on this computer. '

/** The one decision for a start: untouched, a tree worker (note and access mode), waiting in line, free
 *  of the hold (the owner's own turn in a Home chat), or refused in plain words. */
export function decideAssistantStart(ask: StartAsk): StartDecision {
  if (ask.caller === 'other') {
    return { act: 'pass' }
  }
  if (ask.caller === 'instance-own-turn') {
    return { act: 'free' }
  }
  const agents = ask.holdJobs ? ['claude'] : ['claude', 'codex']
  const say = ask.holdJobs ? heldOnly : only
  if (ask.on) {
    return { act: 'refuse', say: `${say}A paired computer (on) is not allowed here.` }
  }
  if (ask.terminal) {
    return { act: 'refuse', say: `${say}Reusing a terminal is not allowed here.` }
  }
  if (ask.agent !== undefined && !agents.includes(ask.agent)) {
    return {
      act: 'refuse',
      say: `${say}${ask.agent} is not allowed here; leave the agent out or use ${agents.join(' or ')}.`
    }
  }
  if (ask.inTerminal) {
    return { act: 'refuse', say: `${say}This start would open a terminal, not a chat.` }
  }
  // A worker's own helper counts but never waits: its parent would wait for a place its helper holds.
  if (ask.caller === 'worker') {
    return { act: 'tree' }
  }
  return ask.active >= ask.maxWorkers ? { act: 'queue' } : { act: 'tree' }
}

/** "7 of 10 working, 2 waiting in line". */
export function assistantLineHeader(running: number, maxWorkers: number, waiting: number): string {
  const base = `${running} of ${maxWorkers} working`
  return waiting > 0 ? `${base}, ${waiting} waiting in line` : base
}
