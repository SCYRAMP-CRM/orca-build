// What the Assistant's tree may start, and when it waits in line (step 6 of the plan). Pure: the
// gate reads the records and calls this.

/** The note every tree worker is given, so the Assistant's list always has a plain line to show. */
export const ASSISTANT_WORKER_NOTE = [
  '',
  '---',
  'After each step, and at least every 5 minutes, write one plain line of progress with `update_task_progress`: what you just did and what comes next. Prepare everything you can yourself. Going live, making something public, paying, deleting and sending to a person are stopped by Orca until the owner says yes; do not look for a way around it. Use `<temp>\\orca-worker-<your dispatch id>` for temporary files. If your workspace is shared, make a folder `work\\<item number>` in it and stay inside.'
].join('\n')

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
}

export type StartDecision =
  | { act: 'pass' }
  | { act: 'tree' }
  | { act: 'queue' }
  | { act: 'free' }
  | { act: 'refuse'; say: string }

const only = 'Workers of the Assistant run as Claude chats on this computer. '

/** The one decision for a start: untouched, a tree worker (note and ask mode), waiting in line, free
 *  of the hold (the owner's own turn in a Home chat), or refused in plain words. */
export function decideAssistantStart(ask: StartAsk): StartDecision {
  if (ask.caller === 'other') {
    return { act: 'pass' }
  }
  if (ask.caller === 'instance-own-turn') {
    return { act: 'free' }
  }
  if (ask.on) {
    return { act: 'refuse', say: `${only}A paired computer (on) is not allowed here.` }
  }
  if (ask.terminal) {
    return { act: 'refuse', say: `${only}Reusing a terminal is not allowed here.` }
  }
  if (ask.agent !== undefined && ask.agent !== 'claude') {
    return {
      act: 'refuse',
      say: `${only}${ask.agent} is not allowed here; leave the agent out or use claude.`
    }
  }
  if (ask.inTerminal) {
    return { act: 'refuse', say: `${only}This start would open a terminal, not a chat.` }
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
