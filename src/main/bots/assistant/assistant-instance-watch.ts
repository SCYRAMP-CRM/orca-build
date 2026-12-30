// A silent instance (step 9): its turn ended, its job is still open, the item is neither Needs you
// nor Waiting, and nothing runs or waits for it. It gets one handoff, at most twice; after that the
// item's row says stuck and the alerts tell the owner.
import { isLiveBotItemWorker } from '../../../shared/bots/bot-items'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { RpcContext } from '../../runtime/rpc/core'
import { sendItemRequest } from '../../runtime/rpc/methods/bots-items-add'
import { botChatAddress } from '../../runtime/rpc/methods/orchestration/messaging/bot-chat-address'
import { buildSessionCaller } from '../../runtime/rpc/orchestration/callers/session-caller-build'
import { randomUUID } from 'node:crypto'
import { readAssistantBook, readAssistantQueue, updateAssistantBook } from './assistant-book'
import { assistantTreeContext } from './assistant-context'
import { NUDGE_TEXT, owesNudge } from './assistant-instances'

/** Looks at the jobs of an instance whose turn just ended; nudges the silent ones. Never throws. */
export async function checkInstanceJobs(
  runtime: OrcaRuntimeService,
  instanceSessionId: string
): Promise<void> {
  try {
    const tree = assistantTreeContext(runtime)
    const mine = tree.canonical(instanceSessionId)
    const jobs = readAssistantBook().jobs.filter(
      (job) => !job.pendingDelivery && tree.canonical(job.instanceSessionId) === mine
    )
    const place = runtime.bots.list().find((bot) => bot.assistantChat)
    if (jobs.length === 0 || !place?.assistantChat) {
      return
    }
    const queued = new Set(readAssistantQueue().map((entry) => entry.itemUid))
    const store = runtime.botItems.store()
    for (const job of jobs) {
      const record = await store.get(job.itemUid)
      if (!record) {
        continue
      }
      const [view] = await runtime.botItems.views([record], true)
      if (!view) {
        continue
      }
      const hasWork =
        queued.has(job.itemUid) ||
        view.links.some((link) => link.kind === 'dispatch' && isLiveBotItemWorker(link.state))
      if (!owesNudge(job, { status: view.status, hasWork })) {
        continue
      }
      updateAssistantBook((book) => {
        const found = book.jobs.find((entry) => entry.itemUid === job.itemUid)
        if (found) {
          found.nudges += 1
        }
      })
      const caller = await buildSessionCaller(
        runtime,
        place.assistantChat.sessionId,
        'orchestration.send'
      )
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: sendItemRequest reads only the runtime and the caller.
      const context = { runtime, orchestrationCaller: caller } as unknown as RpcContext
      const to = await botChatAddress(runtime, `bot:${place.name}`, instanceSessionId)
      const sent = await sendItemRequest(context, {
        type: 'handoff',
        to,
        messageId: `msg_assistant_nudge_${job.itemUid.replaceAll('-', '')}_${randomUUID().slice(0, 8)}`,
        subject: `Item #${record.number} is still open`,
        body: NUDGE_TEXT(record.number),
        chatPicked: true
      })
      sent.nudge()
    }
  } catch (error) {
    console.warn('[assistant] could not look at an instance’s jobs', error)
  }
}
